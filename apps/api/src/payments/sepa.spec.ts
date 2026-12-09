import {afterEach,describe,expect,it,vi} from "vitest";
import {createHmac} from "node:crypto";
import {annualOrder,pricing} from "../networks/annual-membership";
import {PortalStore} from "../core/portal.store";
import {AuthService} from "../auth/auth.service";
import {EmailService} from "../auth/email.service";
import {SepaService} from "./sepa.service";
import {applyMonthlySepa,monthlySepaOffer,SEPA_TERMS} from "./sepa-policy";
import {calendarSepaPlan,berlinCalendarDate} from "./calendar-months";
import * as stripe from "./stripe-client";
import type {NetworkRecord} from "../core/domain";

const network={id:"net-a",name:"Testnetz",slug:"testnetz",status:"active",settings:{memberMonthlyNetCents:990}} as NetworkRecord;
const input={legalName:"Test GmbH",invoiceContact:"Test Kontakt",invoiceEmail:"test@example.test",invoiceStreet:"Testweg 1",invoicePostalCode:"12345",invoiceCity:"Teststadt",invoiceCountry:"Deutschland",acceptedMonthlyNetCents:990,authorityConfirmed:true,termsAccepted:true,paymentObligationAccepted:true};
const testCalendar=calendarSepaPlan(berlinCalendarDate(new Date()),990);
const monthly={...input,paymentPlan:"sepa_monthly",acceptedSepaVersion:SEPA_TERMS,acceptedSepaMonthlyGrossCents:1178,monthlyPaymentAccepted:true,acceptedSepaCalendarStart:testCalendar.startsOn,acceptedSepaGrossCents:testCalendar.grossCents,pdfInvoiceAccepted:true};
function enable(){vi.stubEnv("STRIPE_SEPA_ENABLED","true");vi.stubEnv("STRIPE_SEPA_CALENDAR_ENABLED","true");vi.stubEnv("STRIPE_SEPA_COLLECTIONS_ENABLED","true");vi.stubEnv("STRIPE_ALLOW_SANDBOX_MUTATIONS","yes");vi.stubEnv("STRIPE_SEPA_CREDITOR_ID","BE39ZZZCITD000000037");vi.stubEnv("STRIPE_SECRET_KEY","sk_test_fake");vi.stubEnv("STRIPE_WEBHOOK_SECRET","whsec_test_fake");}
function event(type:string,object:any,live=false){
  const raw=Buffer.from(JSON.stringify({id:"evt_test",type,livemode:live,data:{object}})),t=Math.floor(Date.now()/1000);
  return {raw,signature:`t=${t},v1=${createHmac("sha256","whsec_test_fake").update(`${t}.`).update(raw).digest("hex")}`};
}
function fixture(mail?:EmailService){
  enable();const store=new PortalStore();store.networks.set(network.id,structuredClone(network));
  const order=annualOrder(network,"user-a",monthly);order.organizationId="org-a";store.networkOrders.set(order.id,order);
  // These existing tests protect archived v1 Stripe-invoice bookings; never silently migrate them.
  delete order.sepa!.calendarPlan;order.sepa!.version="sepa-monthly-2026-12-07-v1";order.annualNetCents=11880;order.vatCents=2256;order.grossCents=14136;
  const persist=vi.spyOn(store,"persist").mockResolvedValue();
  const auth={authenticate:(header:string)=>{if(header!=="Bearer own")throw Error("unauthorized");return {id:"user-a"};}} as unknown as AuthService;
  return {store,order,persist,service:new SepaService(store,auth,mail)};
}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});

describe("monthly SEPA booking policy",()=>{
  it("keeps annual default and all existing orders untouched when disabled",()=>{
    vi.stubEnv("STRIPE_SEPA_ENABLED","false");
    const order=annualOrder(network,"user-a",input),before=structuredClone(order);
    expect(order.paymentPlan).toBeUndefined();expect(order.grossCents).toBe(14137);
    applyMonthlySepa(order,network,input);expect(order).toEqual(before);
    expect(pricing(network).monthlySepa.available).toBe(false);
    expect(()=>annualOrder(network,"user-a",monthly)).toThrow(/nicht verfügbar/);
  });
  it("snapshots twelve monthly gross rates without changing the contracted service period",()=>{
    enable();const order=annualOrder(network,"user-a",monthly);
    expect(order).toMatchObject({paymentPlan:"sepa_monthly",minimumTermMonths:12,monthlyNetCents:990,annualNetCents:testCalendar.netCents,vatCents:testCalendar.vatCents,grossCents:testCalendar.grossCents,paymentStatus:"open",paymentDueAt:null,termsVersion:"agb-2026-12-09-sepa-kalender"});
    expect(order.sepa).toMatchObject({monthlyVatCents:188,monthlyGrossCents:1178,status:"mandate_pending",invoices:[]});
    expect(new Date(order.serviceEndsAt!).getUTCFullYear()).toBe(new Date(order.serviceStartsAt!).getUTCFullYear()+1);
    const store=new PortalStore();store.networkOrders.set(order.id,order);
    const restored=new PortalStore();(restored as any).hydrate(JSON.parse(store.snapshot()));
    expect(restored.networkOrders.get(order.id)).toEqual(order);
  });
  it.each([{monthlyPaymentAccepted:false},{acceptedSepaVersion:"old"},{acceptedSepaMonthlyGrossCents:1177},{invoiceCountry:"Österreich"},{paymentPlan:"fake"}])("rejects unconfirmed or manipulated terms: %j",change=>{
    enable();expect(()=>annualOrder(network,"user-a",{...monthly,...change})).toThrow();
  });
  it("does not offer SEPA for free, central or seasonal agreements",()=>{
    enable();for(const settings of [{memberPaymentModel:"network"},{billingMode:"cooperation_free"},{memberBilling:{months:5}},{memberBilling:{months:12,paidFrom:"2027-01-01"}},{memberBilling:{months:12,freeUntil:"2027-01-01"}}]){
      expect(monthlySepaOffer({...network,settings:{...network.settings,...settings}} as NetworkRecord).available).toBe(false);
    }
    expect(()=>annualOrder(network,"user-a",monthly,undefined,true)).toThrow(/nicht verfügbar/);
    expect(()=>annualOrder(network,"user-a",monthly,{reference:"manual"})).toThrow(/nicht verfügbar/);
  });
});

describe("Stripe boundary",()=>{
  it("allows local return URLs only in isolated test mode with a sandbox key",()=>{
    const f=fixture();vi.stubEnv("NODE_ENV","test");vi.stubEnv("STRIPE_TEST_RETURN_ORIGIN","http://127.0.0.1:8118");
    expect((f.service as any).baseUrl()).toBe("http://127.0.0.1:8118");
    vi.stubEnv("NODE_ENV","production");
    expect((f.service as any).baseUrl()).toBe("https://unternehmer-netzwerke.de");
    vi.stubEnv("NODE_ENV","test");vi.stubEnv("STRIPE_SECRET_KEY","rk_live_fake");
    expect((f.service as any).baseUrl()).toBe("https://unternehmer-netzwerke.de");
  });
  it.each(["https://127.0.0.1:8118","http://example.test","http://user:pass@127.0.0.1:8118"])("rejects unsafe test return origin %s",origin=>{
    const f=fixture();vi.stubEnv("NODE_ENV","test");vi.stubEnv("STRIPE_TEST_RETURN_ORIGIN",origin);
    expect(()=>(f.service as any).baseUrl()).toThrow(/Testadresse/);
  });
  it("checks exact raw body, timestamp, signature and test/live mode",()=>{
    enable();const e=event("invoice.paid",{id:"in_1"});
    expect(stripe.verifyStripeEvent(e.raw,e.signature).type).toBe("invoice.paid");
    expect(()=>stripe.verifyStripeEvent(Buffer.from(e.raw+" "),e.signature)).toThrow(/Signatur/);
    expect(()=>stripe.verifyStripeEvent(e.raw,e.signature,undefined,Date.now()+301000)).toThrow(/Abgelaufene/);
    expect(()=>stripe.verifyStripeEvent(e.raw,"t=1,t=2,v1="+"0".repeat(64))).toThrow();
    expect(()=>stripe.verifyStripeEvent(undefined,e.signature)).toThrow();
    const live=event("invoice.paid",{},true);expect(()=>stripe.verifyStripeEvent(live.raw,live.signature)).toThrow(/Unpassende/);
  });
  it.each(["http://checkout.stripe.com/x","https://evil.test/x","https://checkout.stripe.com.evil.test/x","https://user:pass@checkout.stripe.com/x"])("rejects unsafe checkout URL %s",url=>expect(()=>stripe.stripeCheckoutUrl(url)).toThrow());
  it("pins provider/version and idempotency key and never returns raw provider errors",async()=>{
    enable();const request=vi.fn().mockResolvedValue(new Response(JSON.stringify({id:"cus_test"}),{status:200}));vi.stubGlobal("fetch",request);
    await stripe.stripeRequest("/customers",{name:"Test"},"order-test");
    expect(request.mock.calls[0][0]).toBe("https://api.stripe.com/v1/customers");
    expect(request.mock.calls[0][1].headers).toMatchObject({"Stripe-Version":"2025-06-30.basil","Idempotency-Key":"un-sepa-v1-order-test"});
    expect(new URLSearchParams(request.mock.calls[0][1].body).get("metadata[portal_app]")).toBe("unternehmer-netzwerke");
    request.mockResolvedValue(new Response(JSON.stringify({secret:"never show"}),{status:400}));
    await expect(stripe.stripeRequest("/customers")).rejects.not.toThrow(/never show/);
  });
});

describe("SEPA checkout ownership and collection",()=>{
  it("keeps a rejected calendar mandate retryable instead of persisting an incomplete success marker",async()=>{
    const f=fixture(),s=f.order.sepa!;s.calendarPlan=structuredClone(testCalendar);s.customerId="cus_test";s.checkoutId="cs_test";
    f.order.status="rejected";
    const before=JSON.stringify(s);
    vi.spyOn(stripe,"stripeRequest").mockImplementation(async path=>{
      if(path.startsWith("/setup_intents/"))return {id:"seti_test",status:"succeeded",customer:"cus_test",payment_method:"pm_test",mandate:"mandate_test",metadata:{portal_order:f.order.id}};
      if(path.startsWith("/payment_methods/"))return {id:"pm_test",type:"sepa_debit",customer:"cus_test",sepa_debit:{last4:"3000"}};
      return {id:"mandate_test",status:"active",type:"multi_use",payment_method:"pm_test",payment_method_details:{sepa_debit:{reference:"TEST-REF"}}};
    });
    const e=event("checkout.session.completed",{id:"cs_test",mode:"setup",status:"complete",customer:"cus_test",setup_intent:"seti_test",metadata:{portal_order:f.order.id}});
    await expect(f.service.webhook(e.raw,e.signature)).rejects.toThrow(/nicht mehr aktiv/);
    expect(JSON.stringify(s)).toBe(before);expect(f.persist).not.toHaveBeenCalled();
    f.order.status="accepted";await f.service.webhook(e.raw,e.signature);
    expect(s).toMatchObject({status:"active",mandateId:"mandate_test",mandateReference:"TEST-REF"});expect(s.scheduleId).toBeUndefined();
  });
  it("ignores another portal's signed event even if it carries an existing local order ID",async()=>{
    const f=fixture(),before=JSON.stringify(f.order),request=vi.spyOn(stripe,"stripeRequest");
    const e=event("checkout.session.completed",{id:"cs_foreign",metadata:{portal_app:"rechtsfall-check",portal_order:f.order.id}});
    await expect(f.service.webhook(e.raw,e.signature)).resolves.toEqual({received:true});
    expect(JSON.stringify(f.order)).toBe(before);expect(request).not.toHaveBeenCalled();expect(f.persist).not.toHaveBeenCalled();
  });
  it("requires own booking and never exposes another organization payment reference",async()=>{
    const f=fixture(),request=vi.spyOn(stripe,"stripeRequest");
    await expect(f.service.checkout("Bearer other",f.order.id)).rejects.toThrow();
    await expect(f.service.checkout("Bearer own","another-order")).rejects.toThrow();
    expect(()=>f.service.forOrganization("Bearer own","another-org")).toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  it("creates a hosted mandate form, not a payment, with immutable booking metadata",async()=>{
    const f=fixture(),request=vi.spyOn(stripe,"stripeRequest").mockImplementation(async path=>path==="/customers"?{id:"cus_test"}:{id:"cs_test",url:"https://checkout.stripe.com/c/pay/test"});
    const before=[f.order.serviceStartsAt,f.order.serviceEndsAt];
    await expect(f.service.checkout("Bearer own",f.order.id)).resolves.toEqual({url:"https://checkout.stripe.com/c/pay/test"});
    expect(request.mock.calls[1][1]).toMatchObject({mode:"setup",currency:"eur","payment_method_types[0]":"sepa_debit","metadata[portal_order]":f.order.id});
    expect(request.mock.calls[1][1]).not.toHaveProperty("setup_intent_data[usage]");
    expect(request.mock.calls[1][1]).toHaveProperty("setup_intent_data[metadata][portal_app]","unternehmer-netzwerke");
    expect(request.mock.calls[0][1]?.["invoice_settings[footer]"]).toContain("unternehmer-netzwerke.de");
    expect(f.order.paymentStatus).toBe("open");expect(f.order.sepa?.scheduleId).toBeUndefined();
    expect([f.order.serviceStartsAt,f.order.serviceEndsAt]).toEqual(before);expect(f.persist).toHaveBeenCalledTimes(2);
  });
  it("refuses new mandates after the permitted booking window",async()=>{
    const f=fixture(),request=vi.spyOn(stripe,"stripeRequest");f.order.submittedAt=new Date(Date.now()-86401000).toISOString();
    await expect(f.service.checkout("Bearer own",f.order.id)).rejects.toThrow(/24 Stunden/);expect(request).not.toHaveBeenCalled();
  });
  it("creates exactly one finite schedule only after a verified reusable mandate",async()=>{
    const f=fixture(),s=f.order.sepa!;s.customerId="cus_test";s.checkoutId="cs_test";
    const request=vi.spyOn(stripe,"stripeRequest").mockImplementation(async (path,fields)=>{
      if(path==="/setup_intents/seti_test")return {id:"seti_test",status:"succeeded",customer:"cus_test",payment_method:"pm_test",mandate:"mandate_test",metadata:{portal_order:f.order.id}};
      if(path==="/payment_methods/pm_test")return {id:"pm_test",type:"sepa_debit",customer:"cus_test"};
      if(path==="/mandates/mandate_test")return {id:"mandate_test",status:"active",type:"multi_use",payment_method:"pm_test"};
      if(path.startsWith("/subscription_schedules?"))return {data:[]};
      if(path==="/prices")return {id:"price_test"};if(path==="/tax_rates")return {id:"txr_test"};
      if(path==="/subscription_schedules"&&fields)return {id:"sub_sched_test",subscription:"sub_test"};
      throw Error("Unexpected request");
    });
    const e=event("checkout.session.completed",{id:"cs_test",mode:"setup",status:"complete",customer:"cus_test",setup_intent:"seti_test",metadata:{portal_order:f.order.id}});
    await f.service.webhook(e.raw,e.signature);await f.service.webhook(e.raw,e.signature);
    const schedules=request.mock.calls.filter(([p])=>p==="/subscription_schedules");expect(schedules).toHaveLength(1);
    expect(schedules[0][1]).toMatchObject({end_behavior:"cancel","phases[0][iterations]":"12","phases[0][proration_behavior]":"none"});
    expect(s).toMatchObject({scheduleId:"sub_sched_test",subscriptionId:"sub_test",status:"collecting"});expect(f.order.paymentStatus).toBe("open");
  });
  it("blocks a duplicate collection after an ambiguous provider timeout",async()=>{
    const f=fixture(),s=f.order.sepa!;s.customerId="cus_test";s.checkoutId="cs_test";s.scheduleAttemptedAt=new Date().toISOString();
    const request=vi.spyOn(stripe,"stripeRequest").mockImplementation(async path=>{
      if(path.startsWith("/setup_intents/"))return {id:"seti_test",status:"succeeded",customer:"cus_test",payment_method:"pm_test",mandate:"mandate_test",metadata:{portal_order:f.order.id}};
      if(path.startsWith("/payment_methods/"))return {id:"pm_test",type:"sepa_debit",customer:"cus_test"};
      if(path.startsWith("/mandates/"))return {status:"active",type:"multi_use",payment_method:"pm_test"};
      return {data:[]};
    });
    const e=event("checkout.session.completed",{id:"cs_test",mode:"setup",status:"complete",customer:"cus_test",setup_intent:"seti_test",metadata:{portal_order:f.order.id}});
    await expect(f.service.webhook(e.raw,e.signature)).rejects.toThrow(/manuell prüfen/);
    expect(s.status).toBe("review");expect(request.mock.calls.some(([,fields])=>!!fields)).toBe(false);
  });
});

describe("authoritative, idempotent monthly payment reporting",()=>{
  function invoice(f:ReturnType<typeof fixture>,change:any={}){
    f.order.sepa!.customerId="cus_test";f.order.sepa!.subscriptionId="sub_test";
    return {id:"in_test",customer:"cus_test",parent:{subscription_details:{subscription:"sub_test",metadata:{portal_order:f.order.id}}},currency:"eur",status:"paid",amount_paid:1178,amount_due:1178,created:Math.floor(Date.now()/1000),status_transitions:{paid_at:Math.floor(Date.now()/1000)},hosted_invoice_url:"https://invoice.stripe.com/i/test",...change};
  }
  it("sends an own-portal monthly invoice notice once under concurrent duplicate delivery",async()=>{
    const send=vi.fn().mockResolvedValue(undefined),f=fixture({sendSepaInvoiceStatus:send} as unknown as EmailService),v=invoice(f);
    vi.spyOn(stripe,"stripeRequest").mockResolvedValue(v);const e=event("invoice.paid",v);
    await Promise.all([f.service.webhook(e.raw,e.signature),f.service.webhook(e.raw,e.signature)]);
    await f.service.webhook(e.raw,e.signature);
    expect(send).toHaveBeenCalledTimes(1);expect(send.mock.calls[0][0]).toMatchObject({to:input.invoiceEmail,paid:true,grossCents:1178});
    expect(f.order.sepa!.invoices[0].paidEmailSentAt).toBeTruthy();expect(f.order.paymentStatus).toBe("open");
  });
  it.each([true,false])("retries failed mail delivery without changing payment truth (paid=%s)",async paid=>{
    const send=vi.fn().mockRejectedValueOnce(Error("mail unavailable")).mockResolvedValue(undefined);
    const f=fixture({sendSepaInvoiceStatus:send} as unknown as EmailService),v=invoice(f,paid?{}:{status:"open",amount_paid:0});
    vi.spyOn(f.store,"homepageReadsSafe").mockReturnValue(true);
    vi.spyOn(stripe,"stripeRequest").mockImplementation(async path=>path.startsWith("/invoices?")?{data:[v]}:path.startsWith("/invoice_payments?")?{data:[]}:path.startsWith("/subscriptions/")?{status:"active"}:v);
    const e=event(paid?"invoice.paid":"invoice.payment_failed",v);
    await expect(f.service.webhook(e.raw,e.signature)).rejects.toThrow("mail unavailable");
    expect(f.order.sepa!.invoices[0].status).toBe(paid?"paid":"failed");
    await f.service.reconcile();expect(send).toHaveBeenCalledTimes(2);
    expect(f.order.sepa!.invoices[0][paid?"paidEmailSentAt":"failedEmailSentAt"]).toBeTruthy();
  });
  it("counts duplicate notifications once and does not treat one paid rate as the entire year",async()=>{
    const f=fixture(),v=invoice(f);vi.spyOn(stripe,"stripeRequest").mockResolvedValue(v);const e=event("invoice.paid",v);
    await f.service.webhook(e.raw,e.signature);await f.service.webhook(e.raw,e.signature);
    expect(f.order.sepa!.invoices).toHaveLength(1);expect(f.order.sepa!.status).toBe("active");expect(f.order.paymentStatus).toBe("open");
    for(let i=1;i<12;i++){const value={...v,id:"in_"+i};vi.mocked(stripe.stripeRequest).mockResolvedValue(value);const next=event("invoice.paid",value);await f.service.webhook(next.raw,next.signature);}
    expect(f.order.paymentStatus).toBe("paid");expect(f.order.sepa!.status).toBe("completed");
  });
  it("uses canonical invoice status so an old failed event cannot overwrite a later payment",async()=>{
    const f=fixture(),v=invoice(f);vi.spyOn(stripe,"stripeRequest").mockResolvedValue(v);const e=event("invoice.payment_failed",{...v,status:"open"});
    await f.service.webhook(e.raw,e.signature);expect(f.order.sepa!.invoices[0].status).toBe("paid");
  });
  it("recovers missing paid notifications by periodic read-only provider reconciliation even with signup disabled",async()=>{
    const f=fixture(),v=invoice(f);f.order.sepa!.status="collecting";vi.stubEnv("STRIPE_SEPA_ENABLED","false");
    vi.spyOn(f.store,"homepageReadsSafe").mockReturnValue(true);
    const request=vi.spyOn(stripe,"stripeRequest").mockImplementation(async path=>path.startsWith("/invoices?")?{data:[v]}:path.startsWith("/subscriptions/")?{status:"active"}:v);
    await f.service.reconcile();expect(f.order.sepa!.invoices).toHaveLength(1);expect(f.order.sepa!.status).toBe("active");
    expect(request.mock.calls.every(([,fields])=>fields===undefined)).toBe(true);
  });
  it("does not confuse an open asynchronous SEPA invoice with a failed collection",async()=>{
    const f=fixture(),v=invoice(f,{status:"open",amount_paid:0});f.order.sepa!.status="collecting";
    vi.spyOn(f.store,"homepageReadsSafe").mockReturnValue(true);
    vi.spyOn(stripe,"stripeRequest").mockImplementation(async path=>path.startsWith("/invoices?")?{data:[v]}:path.startsWith("/subscriptions/")?{status:"active"}:v);
    await f.service.reconcile();expect(f.order.sepa!.invoices).toHaveLength(0);expect(f.order.paymentStatus).toBe("open");expect(f.order.sepa!.status).toBe("collecting");
    const failed=event("invoice.payment_failed",v);await f.service.webhook(failed.raw,failed.signature);
    expect(f.order.paymentStatus).toBe("overdue");expect(f.order.sepa!.status).toBe("payment_failed");
  });
  it.each([{customer:"cus_other"},{amount_paid:999},{currency:"usd"}])("rejects invoice mismatch %j",async change=>{
    const f=fixture(),v=invoice(f,change);vi.spyOn(stripe,"stripeRequest").mockResolvedValue(v);const e=event("invoice.paid",v);
    await expect(f.service.webhook(e.raw,e.signature)).rejects.toThrow();expect(f.order.sepa!.invoices).toHaveLength(0);
  });
  it("requests provider retry when the first invoice arrives before subscription persistence",async()=>{
    const f=fixture(),v=invoice(f);f.order.sepa!.subscriptionId=undefined;const e=event("invoice.paid",v);
    await expect(f.service.webhook(e.raw,e.signature)).rejects.toThrow(/noch zugeordnet/);
  });
  it("retains refund/dispute review against later stale paid events",async()=>{
    const f=fixture(),v=invoice(f);vi.spyOn(stripe,"stripeRequest").mockImplementation(async path=>{
      if(path.startsWith("/charges/"))return {payment_intent:"pi_test"};
      if(path.startsWith("/invoice_payments?"))return {data:[{invoice:"in_test"}]};return v;
    });
    const paid=event("invoice.paid",v);await f.service.webhook(paid.raw,paid.signature);
    const refund=event("charge.refunded",{id:"ch_test"});await f.service.webhook(refund.raw,refund.signature);await f.service.webhook(paid.raw,paid.signature);
    expect(f.order.sepa!.status).toBe("review");expect(f.order.sepa!.invoices[0].status).toBe("review");expect(f.order.paymentStatus).not.toBe("paid");
  });
  it("does not hide an unresolved refund/dispute review when the subscription ends",async()=>{
    const f=fixture();f.order.sepa!.subscriptionId="sub_test";f.order.sepa!.status="review";
    vi.spyOn(stripe,"stripeRequest").mockResolvedValue({status:"canceled"});
    const deleted=event("customer.subscription.deleted",{id:"sub_test"});
    await f.service.webhook(deleted.raw,deleted.signature);
    expect(f.order.sepa!.status).toBe("review");expect(f.order.paymentStatus).toBe("open");
  });
  it.each([{refunded:true},{amount_refunded:1},{disputed:true}])("recovers a missed reversal webhook from canonical payment state: %j",charge=>{
    const f=fixture(),v=invoice(f);vi.spyOn(f.store,"homepageReadsSafe").mockReturnValue(true);
    vi.spyOn(stripe,"stripeRequest").mockImplementation(async path=>{
      if(path.startsWith("/invoices?"))return {data:[v]};
      if(path.startsWith("/invoice_payments?"))return {data:[{invoice:v.id,payment:{type:"payment_intent",payment_intent:"pi_test"}}]};
      if(path.startsWith("/payment_intents/"))return {customer:"cus_test",latest_charge:charge};
      if(path.startsWith("/subscriptions/"))return {status:"canceled"};return v;
    });
    return f.service.reconcile().then(()=>{
      expect(f.order.sepa!.status).toBe("review");expect(f.order.sepa!.invoices[0].status).toBe("review");expect(f.order.paymentStatus).toBe("open");
    });
  });
});
