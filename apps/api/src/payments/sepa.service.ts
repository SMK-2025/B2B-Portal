import { Injectable, BadRequestException, NotFoundException, ConflictException, ServiceUnavailableException, Logger, OnModuleInit, OnApplicationShutdown } from "@nestjs/common";
import { PortalStore } from "../core/portal.store";
import { AuthService } from "../auth/auth.service";
import type { NetworkOrderRecord } from "../core/domain";
import { stripeSepaConfigured } from "./sepa-policy";
import { stripeCheckoutUrl, stripeRequest, verifyStripeEvent } from "./stripe-client";

const idOf=(v:any):string=>typeof v==="string"?v:typeof v?.id==="string"?v.id:"";
@Injectable()
export class SepaService implements OnModuleInit,OnApplicationShutdown {
  private readonly working = new Set<string>();
  private readonly logger=new Logger(SepaService.name);
  private timer?:ReturnType<typeof setInterval>;
  private reconciling=false;
  private cursor=0;
  constructor(private store:PortalStore, private auth:AuthService){}
  onModuleInit(){
    if(process.env.NODE_ENV==="test")return;
    this.timer=setInterval(()=>void this.reconcile(),300_000);this.timer.unref();
  }
  onApplicationShutdown(){if(this.timer)clearInterval(this.timer);}
  /** Recovery is independent of the rollout switch: existing collections must keep syncing. */
  async reconcile(){
    if(this.reconciling || !process.env.STRIPE_SECRET_KEY || !this.store.homepageReadsSafe())return;
    this.reconciling=true;
    try{
      const orders=[...this.store.networkOrders.values()].filter(o=>o.paymentPlan==="sepa_monthly"&&o.sepa&&o.status==="accepted");
      if(!orders.length)return;
      const batch=Array.from({length:Math.min(10,orders.length)},(_,i)=>orders[(this.cursor+i)%orders.length]);
      this.cursor=(this.cursor+batch.length)%orders.length;
      for(const o of batch)try{
        const s=o.sepa!;
        if(!s.scheduleId&&s.checkoutId){
          const checkout=await stripeRequest("/checkout/sessions/"+encodeURIComponent(s.checkoutId));
          if(checkout.status==="complete"&&checkout.mode==="setup"&&idOf(checkout.customer)===s.customerId&&checkout.metadata?.portal_order===o.id)
            await this.startSchedule(o,idOf(checkout.setup_intent));
        }
        if(!s.subscriptionId)continue;
        const invoices=await stripeRequest("/invoices?subscription="+encodeURIComponent(s.subscriptionId)+"&limit=100");
        if(invoices.has_more)throw new ServiceUnavailableException("Unvollständige Monatsrechnungsübersicht.");
        for(const invoice of invoices.data || [])await this.syncInvoice(invoice);
        // A lost refund/dispute webhook must not leave a reversed debit counted as paid.
        await this.auditPaymentReversals(o);
        const subscription=await stripeRequest("/subscriptions/"+encodeURIComponent(s.subscriptionId));
        if(subscription.status==="canceled"&&s.status!=="completed"&&s.status!=="review")s.status="cancelled";
        s.lastSyncedAt=new Date().toISOString();s.lastSyncError=undefined;
        await this.store.persist();
      }catch{
        o.sepa!.lastSyncError="Automatischer Abgleich fehlgeschlagen. Stripe- und Buchungsstatus prüfen.";
        try{await this.store.persist();}catch{/* Keep the original failure visible in operational logs. */}
        this.logger.error(`SEPA-Abgleich für Buchung ${o.id} fehlgeschlagen. Stripe-Status prüfen; keine zusätzlichen Einzüge ausgelöst.`);
      }
    }finally{this.reconciling=false;}
  }
  private owned(auth:string|undefined, orderId:string) {
    const user=this.auth.authenticate(auth);
    const o=this.store.networkOrders.get(orderId);
    if(!o || o.orderedByUserId!==user.id || o.kind!=="member_annual" || o.status!=="accepted" || o.paymentPlan!=="sepa_monthly" || !o.sepa)
      throw new NotFoundException("Monatliche Buchung nicht gefunden.");
    return o;
  }
  private baseUrl() {
    // Test redirects are confined to loopback and can never be enabled with a live key.
    if(process.env.NODE_ENV === "test" && /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY || "") && process.env.STRIPE_TEST_RETURN_ORIGIN){
      const local=new URL(process.env.STRIPE_TEST_RETURN_ORIGIN);
      if(local.protocol!=="http:" || local.hostname!=="127.0.0.1" || local.username || local.password)
        throw new ServiceUnavailableException("Ungültige lokale Testadresse.");
      return local.origin;
    }
    const url=new URL(process.env.PUBLIC_WEB_URL || "https://unternehmer-netzwerke.de");
    if(url.protocol!=="https:" || !["unternehmer-netzwerke.de","b2b-matching.de"].includes(url.hostname))
      throw new ServiceUnavailableException("Öffentliche Zahlungsadresse nicht eingerichtet.");
    return url.origin;
  }
  async checkout(auth:string|undefined, orderId:string) {
    const o=this.owned(auth,orderId),s=o.sepa!;
    if(!stripeSepaConfigured()) throw new ServiceUnavailableException("SEPA ist noch nicht freigeschaltet.");
    if(!Number.isFinite(Date.parse(o.submittedAt)) || Date.now()-Date.parse(o.submittedAt)>86_400_000)
      throw new ConflictException("Mandat bitte innerhalb von 24 Stunden nach Buchung abschließen. Für diese Buchung ist eine manuelle Prüfung erforderlich.");
    if(s.scheduleId || s.scheduleAttemptedAt) throw new ConflictException("Das Mandat wurde bereits verarbeitet. Bitte Zahlungsstatus prüfen.");
    if(this.working.has(o.id)) throw new ConflictException("Die Zahlungsseite wird bereits vorbereitet.");
    this.working.add(o.id);
    try {
      if(s.checkoutId) {
        const existing=await stripeRequest("/checkout/sessions/"+encodeURIComponent(s.checkoutId));
        if(existing.status==="open") return {url:stripeCheckoutUrl(existing.url)};
        if(existing.status!=="expired") throw new ConflictException("Mandat wird verarbeitet. Bitte Zahlungsstatus prüfen.");
        s.checkoutAttempt=(s.checkoutAttempt || 0)+1;
        s.checkoutId=undefined;
      }
      if(!s.customerId) {
        const c=await stripeRequest("/customers",{name:o.invoiceCompany,email:o.invoiceEmail,
          "address[line1]":o.invoiceStreet,"address[postal_code]":o.invoicePostalCode,
          "address[city]":o.invoiceCity,"address[country]":"DE", "metadata[portal_order]":o.id},"customer-"+o.id);
        s.customerId=c.id;
        await this.store.persist();
      }
      const slug=this.store.networks.get(o.networkId)?.slug;
      if(!slug) throw new NotFoundException("Netzwerk nicht gefunden.");
      const back=this.baseUrl()+"/portal/netzwerk/"+encodeURIComponent(slug)+"/konto?sepa=";
      const monthly=(s.monthlyGrossCents/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
      const session=await stripeRequest("/checkout/sessions",{
        mode:"setup",currency:"eur",customer:s.customerId!,"payment_method_types[0]":"sepa_debit",
        locale:"de",billing_address_collection:"required",
        success_url:back+"eingereicht",cancel_url:back+"abgebrochen",
        client_reference_id:o.id,"metadata[portal_order]":o.id,"metadata[portal_network]":o.networkId,
        "setup_intent_data[metadata][portal_order]":o.id,
        "custom_text[submit][message]":`${monthly} inklusive Umsatzsteuer monatlich, ${o.minimumTermMonths} Monatsraten. Die vereinbarte Vertragslaufzeit bleibt bestehen. Hier erteilen Sie das Lastschriftmandat.`,
      },"checkout-"+o.id+"-"+(s.checkoutAttempt || 0));
      s.checkoutId=session.id;
      await this.store.persist();
      return {url:stripeCheckoutUrl(session.url)};
    } finally { this.working.delete(o.id); }
  }
  /** Own billing reference allows retry after a cancelled/expired hosted mandate form. */
  forOrganization(auth:string|undefined, organizationId:string) {
    const user=this.auth.authenticate(auth);
    const o=[...this.store.networkOrders.values()].find(o=>o.organizationId===organizationId && o.orderedByUserId===user.id && o.paymentPlan==="sepa_monthly");
    if(!o) throw new NotFoundException("Monatliche Buchung nicht gefunden.");
    return {orderId:o.id,status:o.sepa?.status};
  }
  async webhook(raw:Buffer|undefined, signature:string|undefined) {
    const event=verifyStripeEvent(raw,signature),v=event.data.object;
    if(event.type==="checkout.session.completed") {
      const o=this.store.networkOrders.get(String(v.metadata?.portal_order || ""));
      if(!o?.sepa || o.paymentPlan!=="sepa_monthly") return {received:true};
      if(o.sepa.checkoutId!==v.id || idOf(v.customer)!==o.sepa.customerId || v.mode!=="setup" || v.status!=="complete")
        throw new BadRequestException("Zahlungszuordnung stimmt nicht überein.");
      await this.startSchedule(o,idOf(v.setup_intent));
    } else if(event.type==="setup_intent.succeeded") {
      const o=this.store.networkOrders.get(String(v.metadata?.portal_order || ""));
      if(o?.sepa && o.paymentPlan==="sepa_monthly") {
        const checkout=await stripeRequest("/checkout/sessions/"+encodeURIComponent(o.sepa.checkoutId || ""));
        if(checkout.status!=="complete" || idOf(checkout.setup_intent)!==v.id || idOf(checkout.customer)!==o.sepa.customerId)
          throw new BadRequestException("Mandat gehört nicht zum Buchungsvorgang.");
        await this.startSchedule(o,v.id);
      }
    } else if(["invoice.paid","invoice.payment_failed","invoice.voided","invoice.marked_uncollectible","invoice.finalization_failed"].includes(event.type)) {
      await this.syncInvoice(v,event.type==="invoice.payment_failed");
    } else if(["charge.refunded","charge.dispute.created"].includes(event.type)) {
      const charge=await stripeRequest("/charges/"+encodeURIComponent(event.type==="charge.refunded"?v.id:idOf(v.charge)));
      const pi=idOf(charge.payment_intent);
      if(pi) {
        const payments=await stripeRequest("/invoice_payments?payment%5Btype%5D=payment_intent&payment%5Bpayment_intent%5D="+encodeURIComponent(pi)+"&limit=100");
        for(const payment of payments.data || []) {
          const invoice=await stripeRequest("/invoices/"+encodeURIComponent(idOf(payment.invoice)));
          const sub=idOf(invoice.parent?.subscription_details?.subscription);
          const o=[...this.store.networkOrders.values()].find(o=>o.sepa?.subscriptionId===sub && !!sub);
          if(!o && this.store.networkOrders.get(String(invoice.parent?.subscription_details?.metadata?.portal_order || ""))?.sepa)
            throw new ServiceUnavailableException("Zahlungszuordnung wird noch gespeichert. Rückmeldung bitte wiederholen.");
          if(!o?.sepa || idOf(invoice.customer)!==o.sepa.customerId)continue;
          const old=o.sepa.invoices.find(i=>i.id===invoice.id);
          if(old)old.status="review";
          else o.sepa.invoices.push({id:invoice.id,status:"review",amount:invoice.amount_paid,created:invoice.created});
          o.sepa.status="review";o.paymentStatus="open";o.paidAt=null;
          await this.store.persist();
        }
      }
    } else if(event.type==="mandate.updated") {
      const o=[...this.store.networkOrders.values()].find(o=>o.sepa?.mandateId===v.id);
      if(o?.sepa && v.status==="inactive") {o.sepa.status="review";o.sepa.error="Mandat nicht mehr aktiv";await this.store.persist();}
    } else if(["customer.subscription.deleted","customer.subscription.updated"].includes(event.type)) {
      const o=[...this.store.networkOrders.values()].find(o=>o.sepa?.subscriptionId===v.id);
      if(o?.sepa) {
        const current=await stripeRequest("/subscriptions/"+encodeURIComponent(v.id));
        if(current.status==="canceled" && o.sepa.status!=="completed" && o.sepa.status!=="review")o.sepa.status="cancelled";
        await this.store.persist();
      }
    }
    return {received:true};
  }
  private async syncInvoice(v:any,failure=false){
    const sub=idOf(v.parent?.subscription_details?.subscription || v.subscription);
    const o=[...this.store.networkOrders.values()].find(o=>o.sepa?.subscriptionId===sub && !!sub);
    if(!o && v.parent?.subscription_details?.metadata?.portal_order && this.store.networkOrders.get(v.parent.subscription_details.metadata.portal_order)?.sepa)
      throw new ServiceUnavailableException("Abonnement wird noch zugeordnet. Zahlungsrückmeldung bitte wiederholen.");
    if(!o?.sepa)return;
    const s=o.sepa;
    // Fetch canonical state; an old failed notification must not undo a later payment.
    const invoice=await stripeRequest("/invoices/"+encodeURIComponent(v.id));
    if(idOf(invoice.customer)!==s.customerId || idOf(invoice.parent?.subscription_details?.subscription || invoice.subscription)!==sub || invoice.currency!=="eur")
      throw new BadRequestException("Rechnungszuordnung stimmt nicht überein.");
    const paid=invoice.status==="paid";
    if(invoice.last_finalization_error){s.status="review";s.error="Monatsrechnung konnte bei Stripe nicht finalisiert werden";await this.store.persist();return;}
    // Open SEPA invoices can be processing for days. They are not failed payments.
    if(!paid && !failure && !["void","uncollectible"].includes(invoice.status))return;
    const amount=paid?invoice.amount_paid:invoice.amount_due;
    if(amount!==s.monthlyGrossCents || invoice.amount_due!==s.monthlyGrossCents){
      s.status="review";s.error="Abweichender Lastschriftbetrag";await this.store.persist();
      throw new BadRequestException("Abweichender Lastschriftbetrag. Manuelle Prüfung erforderlich.");
    }
    const entry={id:invoice.id,status:paid?"paid" as const:"failed" as const,amount,created:invoice.created,
      ...(paid?{paidAt:new Date(invoice.status_transitions.paid_at*1000).toISOString()}:{}),
      ...(typeof invoice.hosted_invoice_url==="string" && /^https:\/\/invoice\.stripe\.com\//.test(invoice.hosted_invoice_url)?{url:invoice.hosted_invoice_url}:{}),
      periodStart:invoice.lines?.data?.[0]?.period?.start,periodEnd:invoice.lines?.data?.[0]?.period?.end};
    const old=s.invoices.findIndex(i=>i.id===entry.id);
    if(old>=0&&s.invoices[old].status==="review")return;
    if(old>=0)s.invoices[old]=entry;else s.invoices.push(entry);
    const paidTotal=s.invoices.filter(i=>i.status==="paid").reduce((n,i)=>n+i.amount,0);
    o.paymentStatus=s.invoices.some(i=>i.status==="review")||s.error?"open":s.invoices.some(i=>i.status==="failed")?"overdue":paidTotal>=(o.grossCents || Infinity)?"paid":"open";
    if(s.invoices.some(i=>i.status==="review")||s.error)s.status="review";
    else if(o.paymentStatus==="paid")s.status="completed";
    else if(s.status!=="cancelled")s.status=o.paymentStatus==="overdue"?"payment_failed":"active";
    o.paidAt=o.paymentStatus==="paid"?entry.paidAt||null:null;
    await this.store.persist();
  }
  private async startSchedule(o:NetworkOrderRecord, setupIntentId:string) {
    const s=o.sepa!;
    if(s.scheduleId)return;
    if(this.working.has(o.id))throw new ConflictException("Mandatsverarbeitung läuft bereits.");
    if(!setupIntentId.startsWith("seti_"))throw new BadRequestException("Ungültiger Mandatsvorgang.");
    this.working.add(o.id);
    try {
      const setup=await stripeRequest("/setup_intents/"+encodeURIComponent(setupIntentId));
      if(setup.status!=="succeeded" || idOf(setup.customer)!==s.customerId || setup.metadata?.portal_order!==o.id)
        throw new BadRequestException("Mandat noch nicht erfolgreich bestätigt.");
      const method=await stripeRequest("/payment_methods/"+encodeURIComponent(idOf(setup.payment_method)));
      const mandate=await stripeRequest("/mandates/"+encodeURIComponent(idOf(setup.mandate)));
      if(method.type!=="sepa_debit" || idOf(method.customer)!==s.customerId || mandate.status!=="active" || mandate.type!=="multi_use" || idOf(mandate.payment_method)!==method.id)
        throw new BadRequestException("Kein aktives wiederverwendbares SEPA-Mandat.");
      s.setupIntentId=setup.id;s.paymentMethodId=method.id;s.mandateId=mandate.id;
      const schedules=await stripeRequest("/subscription_schedules?customer="+encodeURIComponent(s.customerId!)+"&limit=100");
      if(schedules.has_more)throw new ServiceUnavailableException("Abostatus ist nicht vollständig prüfbar. Vor einem Einzug manuell prüfen.");
      let schedule=schedules.data?.find((i:any)=>i.metadata?.portal_order===o.id);
      if(!schedule && s.scheduleAttemptedAt) {
        s.status="review";await this.store.persist();
        throw new ServiceUnavailableException("Unklarer Stripe-Abostatus. Vor erneutem Einzug manuell prüfen.");
      }
      if(!schedule) {
        if(o.status!=="accepted" || Date.parse(o.serviceEndsAt || "")<=Date.now() || Date.now()-Date.parse(o.submittedAt)>86_400_000)
          throw new BadRequestException("Die Buchung ist nicht mehr aktiv.");
        const price=await stripeRequest("/prices",{currency:"eur",unit_amount:String(o.monthlyNetCents),
          tax_behavior:"exclusive","recurring[interval]":"month","product_data[name]":"Mitgliedschaft · unternehmer-netzwerke.de",
          "metadata[portal_order]":o.id},"price-"+o.id);
        const tax=await stripeRequest("/tax_rates",{display_name:"Umsatzsteuer",percentage:"19",inclusive:"false",country:"DE"},"vat-de19");
        s.scheduleAttemptedAt=new Date().toISOString();s.status="collecting";await this.store.persist();
        // Fixed number of monthly collections, no silent renewal beyond the booked term.
        schedule=await stripeRequest("/subscription_schedules",{
          customer:s.customerId!,start_date:"now",end_behavior:"cancel","metadata[portal_order]":o.id,
          "default_settings[collection_method]":"charge_automatically",
          "default_settings[default_payment_method]":method.id,
          "phases[0][items][0][price]":price.id,"phases[0][items][0][quantity]":"1",
          "phases[0][default_tax_rates][0]":tax.id,"phases[0][iterations]":String(o.minimumTermMonths),
          "phases[0][metadata][portal_order]":o.id,"phases[0][proration_behavior]":"none",
        },"schedule-"+o.id);
      }
      s.scheduleId=schedule.id;s.subscriptionId=idOf(schedule.subscription);s.status="collecting";
      await this.store.persist();
    } finally {this.working.delete(o.id);}
  }
  private async auditPaymentReversals(o:NetworkOrderRecord) {
    const s=o.sepa!;
    for(const entry of s.invoices.filter(i=>i.status==="paid")) {
      const payments=await stripeRequest("/invoice_payments?invoice="+encodeURIComponent(entry.id)+"&limit=100");
      if(payments.has_more)throw new ServiceUnavailableException("Unvollständige Zahlungsübersicht.");
      for(const payment of payments.data || []) {
        if(idOf(payment.invoice)!==entry.id || payment.payment?.type!=="payment_intent")continue;
        const pi=await stripeRequest("/payment_intents/"+encodeURIComponent(idOf(payment.payment.payment_intent))+"?expand%5B%5D=latest_charge");
        if(idOf(pi.customer)!==s.customerId)throw new BadRequestException("Zahlungszuordnung stimmt nicht überein.");
        const charge=typeof pi.latest_charge==="object"?pi.latest_charge:pi.latest_charge?await stripeRequest("/charges/"+encodeURIComponent(pi.latest_charge)):null;
        if(charge && (charge.refunded || charge.amount_refunded>0 || charge.disputed)) {
          entry.status="review";s.status="review";o.paymentStatus="open";o.paidAt=null;
          await this.store.persist();
        }
      }
    }
  }
}
