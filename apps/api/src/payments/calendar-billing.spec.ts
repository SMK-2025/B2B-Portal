import {describe,it,expect,vi,afterEach} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {CalendarLedger,type CalendarSql} from "./calendar-ledger";
import {CalendarBillingService} from "./calendar-billing.service";
import {calendarSepaPlan} from "./calendar-months";
import {berlinMidnight,addCalendarDays} from "../networks/invoice-schedule";
import {PortalStore} from "../core/portal.store";
import type {NetworkOrderRecord} from "../core/domain";
import type {AuthService} from "../auth/auth.service";
import type {EmailService} from "../auth/email.service";
import * as stripe from "./stripe-client";
import * as pdf from "../networks/zugferd-invoice";
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();});
const at=(s:string)=>new Date(s+"T12:00:00Z");
async function fixture(start="2026-12-07"){
  vi.stubEnv("STRIPE_SEPA_COLLECTIONS_ENABLED","true");vi.stubEnv("STRIPE_SECRET_KEY","rk_test_isolated");
  const db=new PGlite();
  const adapter=(d:any):CalendarSql=>({unsafe:async(q,p=[])=>q.includes("pg_advisory_xact_lock")?[]:q.startsWith("CREATE")?(await d.exec(q),[]):(await d.query(q,p)).rows,begin:work=>d.transaction((tx:any)=>work(adapter(tx)))});
  await db.exec("CREATE TABLE b2b_invoices(id text PRIMARY KEY,payload jsonb);INSERT INTO b2b_invoices VALUES('legacy','{\"grossCents\":14137}');CREATE SEQUENCE b2b_invoice_sequence START 32");
  const ledger=new CalendarLedger();await ledger.initialize(adapter(db));const store=new PortalStore();
  vi.spyOn(store,"persist").mockResolvedValue();vi.spyOn(store,"homepageReadsSafe").mockReturnValue(true);
  const plan=calendarSepaPlan(start,990),order={id:"order-test",kind:"member_annual",orderedByUserId:"owner",membershipId:"membership",networkId:"network",status:"accepted",paymentPlan:"sepa_monthly",paymentStatus:"open",minimumTermMonths:12,monthlyNetCents:990,annualNetCents:plan.netCents,vatCents:plan.vatCents,grossCents:plan.grossCents,invoiceCompany:"Test GmbH",invoiceContact:"Test Kontakt",invoiceEmail:"test@example.test",invoiceStreet:"Testweg 1",invoicePostalCode:"51371",invoiceCity:"Leverkusen",invoiceCountry:"DE",serviceStartsAt:berlinMidnight(plan.startsOn),serviceEndsAt:berlinMidnight(plan.endsBefore),sepa:{status:"active",customerId:"cus_test",paymentMethodId:"pm_test",mandateId:"mandate_test",mandateReference:"TEST-MANDATE",creditorId:"BE39ZZZCITD000000037",bankLast4:"3000",calendarPlan:plan,invoices:[]}} as unknown as NetworkOrderRecord;
  store.networkOrders.set(order.id,order);store.networks.set("network",{id:"network",status:"active",settings:{}} as any);store.networkMemberships.push({id:"membership",status:"active",role:"member",userId:"owner",networkId:"network"} as any);
  const send=vi.fn().mockResolvedValue(undefined),auth={authenticate:(h:string)=>({id:h==="own"?"owner":"foreign"})} as unknown as AuthService;
  const service=new CalendarBillingService(store,auth,{sendInvoice:send} as unknown as EmailService,ledger);
  vi.spyOn(pdf,"zugferdInvoice").mockImplementation(async data=>{pdf.invoiceXml(data);return new Uint8Array([1,2,3]);});
  const intents=new Map<string,any>(),request=vi.spyOn(stripe,"stripeRequest").mockImplementation(async(path,fields)=>{
    if(path.startsWith("/mandates/"))return {status:"active",payment_method:"pm_test"};
    if(path==="/payment_intents"&&fields){const pi={id:"pi_"+(intents.size+1),status:"processing",amount:Number(fields.amount),amount_received:0,currency:"eur",customer:fields.customer,payment_method:fields.payment_method,metadata:{portal_app:fields["metadata[portal_app]"],portal_order:fields["metadata[portal_order]"],portal_collection:fields["metadata[portal_collection]"]},latest_charge:{refunded:false,amount_refunded:0,disputed:false}};intents.set(pi.id,pi);return pi;}
    if(path.startsWith("/payment_intents?"))return {data:[...intents.values()],has_more:false};
    if(path.startsWith("/payment_intents/")){const pi=intents.get(path.split("/")[2].split("?")[0]);if(pi)return pi;}
    throw Error("Unexpected Stripe request "+path);
  });
  async function payAll(){for(const pi of intents.values()){pi.status="succeeded";pi.amount_received=pi.amount;await service.syncIntent(pi.id,pi.metadata.portal_collection);}}
  return {db,ledger,store,order,plan,service,send,request,intents,payAll};
}
describe("own calendar invoice ledger and matched collections",()=>{
  it("never resumes an old schedule after durable package replacement, but still reconciles its payments",async()=>{
    const f=await fixture();try{
      await f.service.tick(at(f.plan.startsOn));await f.service.tick(at(f.plan.collections[0].collectOn));await f.payAll();
      const before=(await f.ledger.invoices(f.order.id)).length,collections=(await f.ledger.collections(f.order.id)).length;
      await f.ledger.replaceCalendarOrders("new-package",[{orderId:f.order.id,fingerprint:await f.ledger.billingFingerprint(f.order.id)}]);
      await f.service.tick(at("2027-03-01"));
      expect(await f.ledger.invoices(f.order.id)).toHaveLength(before);expect(await f.ledger.collections(f.order.id)).toHaveLength(collections);expect(f.intents.size).toBe(1);
      const pi=[...f.intents.values()][0];expect((await f.ledger.byIntentOrId(pi.id,""))?.order_id).toBe(f.order.id);
    }finally{await f.db.close();}
  });
  it("pauses a replacement's future debits when a credited historical payment is reversed",async()=>{
    const f=await fixture();try{
      await f.service.tick(at(f.plan.startsOn));await f.service.tick(at(f.plan.collections[0].collectOn));await f.payAll();
      await f.ledger.replaceCalendarOrders("new-package",[{orderId:f.order.id,fingerprint:await f.ledger.billingFingerprint(f.order.id)}]);
      const replacement=structuredClone(f.order);replacement.id="new-package";replacement.sepa!.status="active";delete replacement.sepa!.calendarPlan;
      f.store.networkOrders.set(replacement.id,replacement);
      const pi=[...f.intents.values()][0];pi.latest_charge.refunded=true;pi.latest_charge.amount_refunded=pi.amount;
      await f.service.syncIntent(pi.id);
      expect(replacement.sepa!.status).toBe("review");expect(replacement.sepa!.error).toMatch(/frühere Zahlung/);expect(f.intents.size).toBe(1);
    }finally{await f.db.close();}
  });
  it("recognizes a real Stripe failure with a detached method, but rejects another attempted method",async()=>{
    const f=await fixture();try{
      await f.service.tick(at(f.plan.startsOn));await f.service.tick(at(f.plan.collections[0].collectOn));
      const pi=[...f.intents.values()][0];pi.status="requires_payment_method";pi.payment_method=null;pi.last_payment_error={payment_method:{id:"pm_test"}};
      await f.service.syncIntent(pi.id);expect(f.order.sepa!.status).toBe("payment_failed");expect(f.order.paymentStatus).toBe("overdue");
      pi.last_payment_error.payment_method.id="pm_foreign";
      await expect(f.service.syncIntent(pi.id)).rejects.toThrow(/Zuordnung|zuordnung/);
      expect(f.intents.size).toBe(1);
    }finally{await f.db.close();}
  });
  it("stops new bookings if the durable ledger cannot initialize",async()=>{
    const {calendarBillingReady}=await import("./calendar-readiness");
    const ledger=new CalendarLedger();
    await expect(ledger.initialize({unsafe:async()=>{throw Error("database unavailable");},begin:async()=>{throw Error();}})).rejects.toThrow();
    expect(ledger.ready).toBe(false);expect(calendarBillingReady()).toBe(false);
  });
  it("does not repeat an ambiguous debit after a process restart and exposes independent payment status",async()=>{
    const f=await fixture();try{
      await f.service.tick(at(f.plan.startsOn));
      const create=f.request.getMockImplementation()!;
      f.request.mockImplementation(async(path,fields,key)=>{const result=await create(path,fields,key);if(path==="/payment_intents")throw Error("ambiguous network timeout");return result;});
      await f.service.tick(at(f.plan.collections[0].collectOn));expect(f.intents.size).toBe(1);
      f.request.mockImplementation(create);
      const resumedAt=at(addCalendarDays(f.plan.collections[0].collectOn,1));
      // The ledger uses the real database clock, while tick receives a simulated
      // calendar date. Model a restart after the 2-minute safety window explicitly.
      await f.db.query("UPDATE b2b_calendar_collections SET attempted_at=$1 WHERE order_id=$2",[new Date(resumedAt.getTime()-180000).toISOString(),f.order.id]);
      await f.service.tick(resumedAt);
      expect(f.intents.size).toBe(1);expect((await f.ledger.collections(f.order.id))[0].intent_id).toBe([...f.intents.values()][0].id);
      await f.payAll();const rows=await f.service.list("own",f.order.id);
      expect(rows.every(row=>row.status==="sent"&&row.collectionStatus==="paid")).toBe(true);
    }finally{await f.db.close();}
  });
  it.each(["2026-12-07","2026-12-31","2027-01-02"])("keeps every invoice separate, collects exactly the agreed total, then stops: %s",async start=>{
    const f=await fixture(start);try{
      for(const group of f.plan.collections){await f.service.tick(at(group.invoiceOn));await f.service.tick(at(group.collectOn));await f.payAll();}
      const invoices=await f.ledger.invoices(f.order.id),collections=await f.ledger.collections(f.order.id);
      expect(invoices).toHaveLength(13);expect(new Set(invoices.map(i=>i.number)).size).toBe(13);expect(invoices[0].number).toBe("UN-0000032");
      expect(collections).toHaveLength(f.plan.collections.length);expect(collections.every(c=>c.status==="paid"&&c.payload.grossCents>=50)).toBe(true);
      expect([...f.intents.values()].reduce((n,p)=>n+p.amount,0)).toBe(f.plan.grossCents);expect(f.order.paymentStatus).toBe("paid");expect(f.order.sepa!.status).toBe("completed");
      const count=f.intents.size;await f.service.tick(at(addCalendarDays(f.plan.endsBefore,31)));expect(f.intents.size).toBe(count);
      expect(f.request.mock.calls.some(([p])=>/^\/(invoices|subscription_schedules|prices|tax_rates)/.test(p))).toBe(false);
      expect((await f.db.query("SELECT payload FROM b2b_invoices WHERE id='legacy'")).rows).toEqual([{payload:{grossCents:14137}}]);
    }finally{await f.db.close();}
  },30000);
  it("never collects before its own PDF was validated and its invoice mail was confirmed",async()=>{
    const f=await fixture();try{
      vi.mocked(pdf.zugferdInvoice).mockRejectedValueOnce(Error("invalid PDF/A"));await f.service.tick(at(f.plan.startsOn));expect(f.send).not.toHaveBeenCalled();expect(f.intents.size).toBe(0);
      f.send.mockRejectedValueOnce(Error("ambiguous SendGrid timeout"));await f.service.tick(at(f.plan.startsOn));expect(f.order.sepa!.status).toBe("review");
      await f.service.tick(at("2026-12-10"));expect(f.intents.size).toBe(0);expect(f.send).toHaveBeenCalledTimes(1);
    }finally{await f.db.close();}
  });
  it("protects invoice downloads and ignores events from another portal",async()=>{
    const f=await fixture();try{
      await f.service.tick(at(f.plan.startsOn));const invoices=await f.service.list("own",f.order.id);
      expect(invoices).toHaveLength(f.plan.collections[0].periodKeys.length);expect(invoices[0].downloadable).toBe(true);
      await expect(f.service.list("foreign",f.order.id)).rejects.toThrow(/nicht gefunden/);
      await expect(f.service.document("foreign",f.order.id,invoices[0].id)).rejects.toThrow(/nicht gefunden/);
      const count=f.request.mock.calls.length;expect(await f.service.event("payment_intent.succeeded",{id:"pi_foreign",metadata:{portal_app:"rechtsfall-check"}})).toBe(false);expect(f.request.mock.calls).toHaveLength(count);
    }finally{await f.db.close();}
  });
  it("reconciles refunds even with collection disabled, without a second debit",async()=>{
    const f=await fixture();try{
      await f.service.tick(at(f.plan.startsOn));await f.service.tick(at(f.plan.collections[0].collectOn));await f.payAll();
      const pi=[...f.intents.values()][0];pi.latest_charge.refunded=true;vi.stubEnv("STRIPE_SEPA_COLLECTIONS_ENABLED","false");
      await f.service.tick(at("2026-12-12"));expect(f.order.sepa!.status).toBe("review");expect(f.order.paymentStatus).toBe("open");expect(f.intents.size).toBe(1);
      pi.latest_charge.refunded=false;await f.service.syncIntent(pi.id);expect(f.order.sepa!.status).toBe("review");
    }finally{await f.db.close();}
  });
});
