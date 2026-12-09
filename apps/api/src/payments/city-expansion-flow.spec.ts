import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {createHmac} from "node:crypto";
import {PortalStore} from "../core/portal.store";
import {AuthService} from "../auth/auth.service";
import {EmailService} from "../auth/email.service";
import {CalendarLedger,type CalendarSql} from "./calendar-ledger";
import {CityExpansionLedger} from "./city-expansion-ledger";
import {CityExpansionService} from "./city-expansion.service";
import {CalendarBillingService} from "./calendar-billing.service";
import {SepaService} from "./sepa.service";
import {CITY_NETWORKS} from "../networks/city-networks";
import {defaultCityContributionSettings} from "../networks/member-contribution";
import {reconcileCityMembers} from "../networks/city-member-access";
import {annualOrder} from "../networks/annual-membership";
import {berlinMidnight} from "../networks/invoice-schedule";
import type {NetworkRecord} from "../core/domain";
import * as stripe from "./stripe-client";
import * as pdf from "../networks/zugferd-invoice";

const dbs:PGlite[]=[];
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));});
afterEach(async()=>{for(const db of dbs.splice(0))await db.close();vi.restoreAllMocks();vi.unstubAllEnvs();vi.useRealTimers();});
function enable(){for(const key of ["CITY_EXPANSION_ENABLED","STRIPE_SEPA_ENABLED","STRIPE_SEPA_CALENDAR_ENABLED","STRIPE_SEPA_COLLECTIONS_ENABLED"])vi.stubEnv(key,"true");vi.stubEnv("STRIPE_ALLOW_SANDBOX_MUTATIONS","yes");vi.stubEnv("STRIPE_SEPA_CREDITOR_ID","BE39ZZZCITD000000037");vi.stubEnv("STRIPE_SECRET_KEY","sk_test_fake");vi.stubEnv("STRIPE_WEBHOOK_SECRET","whsec_expansion_fake");}
function signed(type:string,object:any){const raw=Buffer.from(JSON.stringify({id:"evt_test",type,livemode:false,data:{object}})),t=Math.floor(Date.now()/1000);return {raw,signature:`t=${t},v1=${createHmac("sha256","whsec_expansion_fake").update(`${t}.`).update(raw).digest("hex")}`};}
async function fixture(oldCity=false){
 enable();const db=new PGlite();dbs.push(db);
 const adapter=(d:any):CalendarSql=>({unsafe:async(q,p=[])=>q.includes("pg_advisory_xact_lock")?[]:q.startsWith("CREATE")?(await d.exec(q),[]):(await d.query(q,p)).rows,begin:work=>d.transaction((t:any)=>work(adapter(t)))});
 await db.exec("CREATE TABLE b2b_invoices(id text PRIMARY KEY,order_id text UNIQUE,number text,payload jsonb,status text,created_at timestamptz DEFAULT now())");
 const ledger=new CalendarLedger();await ledger.initialize(adapter(db));const receipts=new CityExpansionLedger(ledger),store=new PortalStore();
 store.users.clear();store.organizations.clear();store.networks.clear();store.networkMemberships.splice(0);store.memberships.splice(0);store.networkOrders.clear();store.networkContents.clear();store.notifications.splice(0);
 const now=new Date().toISOString(),user={id:"own",email:"own@example.test",passwordHash:"UNCHANGED-HASH",firstName:"Test",lastName:"Member",accountRole:"user",emailVerifiedAt:now,createdAt:now} as const;
 store.users.set(user.id,{...user});store.users.set("foreign",{...user,id:"foreign",email:"foreign@example.test"});
 const auth={authenticate:(h:string)=>{const u=store.users.get(h);if(!u)throw Error("unauthorized");return u;}} as unknown as AuthService;
 const cities=CITY_NETWORKS.map(v=>{const n={id:v.key,slug:v.slug,name:v.city,status:"active",settings:{},createdAt:now,updatedAt:now,enabledModules:[]} as unknown as NetworkRecord;n.settings=defaultCityContributionSettings(n);store.networks.set(n.id,n);return n;});
 const club={id:"club",slug:"bayer04leverkusen",name:"Bayer 04",status:"active",settings:{memberMonthlyNetCents:6900},createdAt:now,updatedAt:now} as NetworkRecord;store.networks.set(club.id,club);
 store.organizations.set("company",{id:"company",legalName:"Test GmbH",displayName:"Test",role:"both",websiteUrl:null,emailDomain:null,reviewStatus:"approved",approvedAt:now,submittedAt:null,createdAt:now});
 const member=(id:string,networkId:string)=>({id,userId:"own",networkId,organizationId:"company",role:"member",status:"active",complimentaryAccess:true,invitedByUserId:null,reviewedByUserId:null,reviewedAt:now,createdAt:now,updatedAt:now} as any);
 store.networkMemberships.push(member("source","club"));store.memberships.push({userId:"own",organizationId:"company",role:"admin"});
 const fields={legalName:"Test GmbH",invoiceContact:"Test Member",invoiceEmail:"billing@example.test",invoiceStreet:"Testweg 1",invoicePostalCode:"12345",invoiceCity:"Teststadt",invoiceCountry:"DE",authorityConfirmed:true,termsAccepted:true,paymentObligationAccepted:true,pdfInvoiceAccepted:true};
 const clubOrder=annualOrder(club,"own",{...fields,acceptedMonthlyNetCents:6900});clubOrder.id="club-contract";clubOrder.organizationId="company";clubOrder.membershipId="source";store.networkOrders.set(clubOrder.id,clubOrder);
 let old:any;
 if(oldCity){store.networkMemberships.push({...member("city-source",cities[0].id),complimentaryAccess:false});old=annualOrder(cities[0],"own",{...fields,acceptedMonthlyNetCents:990,acceptedContributionVersion:cities[0].settings.memberContribution!.version,acceptedBillingVersion:cities[0].settings.memberBilling!.version});old.id="old-city";old.organizationId="company";old.membershipId="city-source";old.paymentStatus="paid";old.serviceStartsAt=berlinMidnight("2026-01-01");old.serviceEndsAt=berlinMidnight("2027-01-01");old.invoiceReference="OLD-0001";store.networkOrders.set(old.id,old);await db.query("INSERT INTO b2b_invoices(id,order_id,number,payload,status) VALUES('old-receipt',$1,'OLD-0001',$2::text::jsonb,'sent')",[old.id,JSON.stringify({number:"OLD-0001",issuedOn:"2026-01-01",dueOn:"2026-01-15",order:old})]);}
 vi.spyOn(store,"persist").mockResolvedValue();vi.spyOn(store,"homepageReadsSafe").mockReturnValue(true);
 const mail={sendInvoice:vi.fn().mockResolvedValue(undefined),sendPrepaidInvoice:vi.fn().mockResolvedValue(undefined),sendCreditNote:vi.fn().mockResolvedValue(undefined)};
 const expand=new CityExpansionService(store,auth,ledger,receipts,mail as unknown as EmailService),calendar=new CalendarBillingService(store,auth,mail as unknown as EmailService,ledger),sepa=new SepaService(store,auth,mail as unknown as EmailService,calendar,expand);
 const generated: any[]=[];vi.spyOn(pdf,"zugferdInvoice").mockImplementation(async d=>{pdf.invoiceXml(d);generated.push(structuredClone(d));return new Uint8Array([37,80,68,70]);});
 const customers=new Map<string,any>(),sessions=new Map<string,any>(),setups=new Map<string,any>(),methods=new Map<string,any>(),mandates=new Map<string,any>(),intents=new Map<string,any>();
 const request=vi.spyOn(stripe,"stripeRequest").mockImplementation(async(path,body,key)=>{
  if(path==="/customers"){const prior=[...customers.values()].find(c=>c.key===key);if(prior)return prior;const c={id:"cus_"+(customers.size+1),key,...body};customers.set(c.id,c);return c;}
  if(path==="/checkout/sessions"){const s={id:"cs_test_"+(sessions.size+1),url:"https://checkout.stripe.com/c/pay_test",status:"open",mode:"setup",customer:body!.customer,metadata:{portal_order:body!["metadata[portal_order]"]}};sessions.set(s.id,s);return s;}
  if(path.startsWith("/checkout/sessions/"))return sessions.get(path.split("/")[3]);
  if(path.startsWith("/setup_intents/"))return setups.get(path.split("/")[2]);
  if(path.startsWith("/payment_methods/"))return methods.get(path.split("/")[2]);
  if(path.startsWith("/mandates/"))return mandates.get(path.split("/")[2]);
  if(path==="/payment_intents"){const p={id:"pi_"+(intents.size+1),status:"processing",amount:Number(body!.amount),amount_received:0,currency:"eur",customer:body!.customer,payment_method:body!.payment_method,metadata:{portal_app:body!["metadata[portal_app]"],portal_order:body!["metadata[portal_order]"],portal_collection:body!["metadata[portal_collection]"]},latest_charge:{refunded:false,amount_refunded:0,disputed:false}};intents.set(p.id,p);return p;}
  if(path.startsWith("/payment_intents/"))return intents.get(path.split("/")[2].split("?")[0]);
  if(path.startsWith("/payment_intents?"))return {data:[...intents.values()],has_more:false};
  throw Error("Unexpected isolated Stripe request "+path);
 });
 async function book(slugs=[cities[1].slug],key="request-key-00000001"){
  const q=await expand.quote("own",{sourceMembershipId:"source",additionalCitySlugs:slugs});const input={...fields,sourceMembershipId:"source",additionalCitySlugs:slugs,acceptedQuoteHash:q.quoteHash,requestKey:key,newCommonTermAccepted:true,monthlyPaymentAccepted:true};return {q,input,result:await expand.book("own",input)};
 }
 async function complete(id:string,foreign=false){await sepa.checkout("own",id);const o=store.networkOrders.get(id)!,s=sessions.get(o.sepa!.checkoutId!);s.status="complete";s.setup_intent="seti_"+id;const pm="pm_"+id,mandate="mandate_"+id;setups.set(s.setup_intent,{id:s.setup_intent,status:"succeeded",customer:s.customer,payment_method:pm,mandate,metadata:{portal_order:id,portal_app:foreign?"rechtsfall-check":stripe.STRIPE_PORTAL_APP}});methods.set(pm,{id:pm,type:"sepa_debit",customer:s.customer,sepa_debit:{last4:"3000"}});mandates.set(mandate,{id:mandate,status:"active",type:"multi_use",payment_method:pm,payment_method_details:{sepa_debit:{reference:"TEST-MANDATE"}}});const event=signed("checkout.session.completed",s);await sepa.webhook(event.raw,event.signature);}
 async function pay(){for(const p of intents.values()){p.status="succeeded";p.amount_received=p.amount;const e=signed("payment_intent.succeeded",p);await sepa.webhook(e.raw,e.signature);}}
 return {db,store,cities,clubOrder,old,ledger,receipts,mail,expand,calendar,sepa,fields,book,complete,pay,intents,request,generated};
}
describe("complete isolated city-membership expansion workflow",()=>{
 it("activates nationwide cities at 149 EUR without changing club contracts or overriding later suspensions",async()=>{
  const f=await fixture(),before=JSON.stringify(f.clubOrder),{result,q}=await f.book(f.cities.slice(0,10).map(c=>c.slug));
  expect(q.monthlyNetCents).toBe(14900);expect(q.nationwide).toBe(true);await f.complete(result.orderId);
  expect(f.store.networkMemberships.filter(m=>m.status==="active"&&m.networkId!=="club")).toHaveLength(f.cities.length);
  const anchor=f.store.networkMemberships.find(m=>m.id===f.store.networkOrders.get(result.orderId)!.membershipId)!;anchor.status="suspended";
  await f.expand.recover();expect(anchor.status).toBe("suspended");expect(JSON.stringify(f.clubOrder)).toBe(before);
 });
 it("halts collection after ambiguous credit mailing without sending the correction twice",async()=>{
  const f=await fixture(true),{result}=await f.book();f.mail.sendCreditNote.mockRejectedValueOnce(Error("network timeout"));
  await f.complete(result.orderId);expect(f.store.networkOrders.get(result.orderId)!.sepa!.status).toBe("review");
  await f.expand.recover();await f.calendar.tick();expect(f.intents.size).toBe(0);expect(f.mail.sendCreditNote).toHaveBeenCalledTimes(1);
  expect((await f.expand.bookings("own"))[0].state).toBe("review");expect(await f.ledger.expansionCanCollect(result.orderId)).toBe(false);
 });
 it("carries unused credit through another expansion and preserves the first package receipts",async()=>{
  const f=await fixture(true),first=await f.book();await f.complete(first.result.orderId);
  const second=await f.book([f.cities[2].slug],"request-key-second-0001");
  expect(second.q.creditGrossCents).toBe(first.q.creditGrossCents);expect(second.q.monthlyNetCents).toBe(2970);
  await f.complete(second.result.orderId);expect(await f.ledger.replacementOrder(first.result.orderId)).toBe(second.result.orderId);
  expect((await f.expand.bookings("own")).find(b=>b.id===first.result.orderId)!.state).toBe("replaced");
  expect(f.mail.sendCreditNote).toHaveBeenCalledTimes(1);expect(f.intents.size).toBe(0);
 });
 it("requires consent, persists one pending booking, validates mandate, then activates only booked cities",async()=>{
  const f=await fixture(),before=JSON.stringify(f.clubOrder),hash=f.store.users.get("own")!.passwordHash;
  const {result,input}=await f.book();expect(f.store.networkMemberships).toHaveLength(1);expect(f.intents.size).toBe(0);
  reconcileCityMembers(f.store,"own");expect(f.store.networkMemberships).toHaveLength(1);
  expect((await f.expand.book("own",input)).orderId).toBe(result.orderId);expect(await f.receipts.account("own")).toHaveLength(1);
  await expect(f.expand.book("own",{...input,termsAccepted:false})).rejects.toThrow(/ausdrücklich/);
  await f.complete(result.orderId);expect((await f.receipts.get(result.orderId))!.status).toBe("accepted");
  expect(f.store.networkMemberships.filter(m=>m.networkId===f.cities[1].id&&m.status==="active")).toHaveLength(1);
  expect(f.store.networkMemberships.some(m=>m.networkId===f.cities[2].id)).toBe(false);expect(JSON.stringify(f.clubOrder)).toBe(before);expect(f.store.users.get("own")!.passwordHash).toBe(hash);expect(f.intents.size).toBe(0);
 });
 it("credits a paid original, preserves its receipt, consolidates the full new term and never double collects",async()=>{
  const f=await fixture(true),oldBefore=structuredClone(f.old),receiptBefore=JSON.stringify((await f.ledger.annualInvoicesForExpansion("old-city"))[0]);
  const {q,result}=await f.book();expect(q.monthlyNetCents).toBe(1980);expect(q.creditGrossCents).toBeGreaterThan(0);
  await f.complete(result.orderId);const o=f.store.networkOrders.get(result.orderId)!,plan=o.sepa!.calendarPlan!;
  expect(o.minimumTermMonths).toBe(12);expect(plan.endsBefore).toBe("2027-12-09");expect(f.old).toEqual({...oldBefore,cityReplacedBy:o.id});
  expect(JSON.stringify((await f.ledger.annualInvoicesForExpansion("old-city"))[0])).toBe(receiptBefore);expect(f.mail.sendCreditNote).toHaveBeenCalledTimes(1);expect(await f.ledger.replacementOrder("old-city")).toBe(o.id);
  for(const c of plan.collections){vi.setSystemTime(new Date(c.invoiceOn+"T12:00:00Z"));await f.calendar.tick();vi.setSystemTime(new Date(c.collectOn+"T12:00:00Z"));await f.calendar.tick();await f.pay();}
  const paid=[...f.intents.values()].reduce((n,p)=>n+p.amount,0);expect(paid+q.creditGrossCents).toBe(plan.grossCents);expect(o.sepa!.status).toBe("completed");
  const count=f.intents.size;await f.calendar.tick();await f.expand.recover();expect(f.intents.size).toBe(count);
  const invoices=await f.ledger.invoices(o.id);expect(invoices.reduce((n,r)=>n+(r.payload.prepaidCents||0),0)).toBe(q.creditGrossCents);
 });
 it("does not mutate old contracts or send a credit when PDF validation fails",async()=>{
  const f=await fixture(true),before=JSON.stringify(f.old),{result}=await f.book();vi.mocked(pdf.zugferdInvoice).mockRejectedValueOnce(Error("invalid PDF/A"));
  await expect(f.complete(result.orderId)).rejects.toThrow(/invalid/);expect(await f.ledger.replacementOrder("old-city")).toBeUndefined();expect(JSON.stringify(f.old)).toBe(before);expect(f.mail.sendCreditNote).not.toHaveBeenCalled();expect(f.intents.size).toBe(0);expect((await f.receipts.get(result.orderId))!.status).toBe("review");
 });
 it("rejects a foreign-portal mandate and never grants another account access",async()=>{
  const f=await fixture(),{result}=await f.book();await expect(f.complete(result.orderId,true)).rejects.toThrow(/Portal/);expect(f.store.networkMemberships).toHaveLength(1);
  await expect(f.expand.creditDownload("foreign",result.orderId,"none")).rejects.toThrow(/nicht gefunden/);expect(f.intents.size).toBe(0);
 });
 it("expires an abandoned mandate without touching the old membership",async()=>{
  const f=await fixture(true),before=JSON.stringify(f.old),{result}=await f.book();vi.setSystemTime(new Date("2026-12-10T13:00:00Z"));await f.expand.recover();
  expect((await f.receipts.get(result.orderId))!.status).toBe("expired");expect(f.store.networkOrders.get(result.orderId)!.status).toBe("cancelled");expect(JSON.stringify(f.old)).toBe(before);expect(f.store.networkMemberships).toHaveLength(2);expect(f.intents.size).toBe(0);
 });
 it("fails closed if the old contract changes after agreement but before mandate confirmation",async()=>{
  const f=await fixture(true),{result}=await f.book();f.old.paymentStatus="open";await expect(f.complete(result.orderId)).rejects.toThrow(/Bestandsbuchung/);expect(await f.ledger.replacementOrder("old-city")).toBeUndefined();expect(f.intents.size).toBe(0);
 });
 it("serializes two different simultaneous checkout attempts for the same company",async()=>{
  const f=await fixture(),q=await f.expand.quote("own",{sourceMembershipId:"source",additionalCitySlugs:[f.cities[1].slug]}),body={...f.fields,sourceMembershipId:"source",additionalCitySlugs:[f.cities[1].slug],acceptedQuoteHash:q.quoteHash,newCommonTermAccepted:true,monthlyPaymentAccepted:true};
  const results=await Promise.allSettled([f.expand.book("own",{...body,requestKey:"parallel-key-00001"}),f.expand.book("own",{...body,requestKey:"parallel-key-00002"})]);
  expect(results.filter(v=>v.status==="fulfilled")).toHaveLength(1);expect(await f.receipts.account("own")).toHaveLength(1);expect(f.intents.size).toBe(0);
 });
});
