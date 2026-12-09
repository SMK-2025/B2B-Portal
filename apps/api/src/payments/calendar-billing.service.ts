import {Injectable,Logger,OnModuleInit,OnApplicationShutdown,BadRequestException,NotFoundException,ServiceUnavailableException} from "@nestjs/common";
import {PortalStore} from "../core/portal.store";
import type {NetworkOrderRecord} from "../core/domain";
import {AuthService} from "../auth/auth.service";
import {EmailService} from "../auth/email.service";
import {CalendarLedger,type CalendarCollectionRow} from "./calendar-ledger";
import {calendarInvoiceData} from "./calendar-invoice";
import {berlinCalendarDate,CALENDAR_SEPA_VERSION} from "./calendar-months";
import {addCalendarDays} from "../networks/invoice-schedule";
import {zugferdInvoice} from "../networks/zugferd-invoice";
import {stripeRequest,STRIPE_PORTAL_APP} from "./stripe-client";
const idOf=(v:any):string=>typeof v==="string"?v:typeof v?.id==="string"?v.id:"";
@Injectable()
export class CalendarBillingService implements OnModuleInit,OnApplicationShutdown {
  private timer?:ReturnType<typeof setInterval>;private running=false;private cursor=0;
  private logger=new Logger(CalendarBillingService.name);
  constructor(private store:PortalStore,private auth:AuthService,private mail:EmailService,private ledger:CalendarLedger){}
  onModuleInit(){if(process.env.NODE_ENV!=="test"){this.timer=setInterval(()=>void this.tick(),60_000);this.timer.unref();}}
  onApplicationShutdown(){if(this.timer)clearInterval(this.timer);}
  private owned(header:string|undefined,id:string){const u=this.auth.authenticate(header),o=this.store.networkOrders.get(id);if(!o||o.orderedByUserId!==u.id||!o.sepa?.calendarPlan)throw new NotFoundException("Monatsbuchung nicht gefunden.");return o;}
  async list(header:string|undefined,id:string){
    this.owned(header,id);const collections=await this.ledger.collections(id);
    return (await this.ledger.invoices(id)).map(({id,period_key,number,payload,status,error,pdf_base64})=>({id,period:period_key,number,from:payload.calendar?.from,until:payload.calendar?.until,grossCents:payload.order.grossCents,prepaidCents:payload.prepaidCents||0,dueGrossCents:(payload.order.grossCents||0)-(payload.prepaidCents||0),collectOn:payload.directDebit?.collectOn,status,error,collectionStatus:collections.find(c=>c.payload.periodKeys.includes(period_key))?.status||"pending",downloadable:!!pdf_base64}));
  }
  async document(header:string|undefined,orderId:string,id:string){this.owned(header,orderId);const doc=await this.ledger.document(orderId,id);if(!doc)throw new NotFoundException("Rechnung nicht gefunden.");return doc;}
  async tick(now=new Date()){
    if(this.running||!this.ledger.ready||!process.env.STRIPE_SECRET_KEY||!this.store.homepageReadsSafe())return;
    this.running=true;
    try{
      const orders=[...this.store.networkOrders.values()].filter(o=>o.paymentPlan==="sepa_monthly"&&o.sepa?.calendarPlan?.version===CALENDAR_SEPA_VERSION);
      const batch=Array.from({length:Math.min(10,orders.length)},(_,i)=>orders[(this.cursor+i)%orders.length]);if(orders.length)this.cursor=(this.cursor+batch.length)%orders.length;
      for(const o of batch)try{await this.orderTick(o,berlinCalendarDate(now),now);}catch{
        o.sepa!.lastSyncError="Kalenderabrechnung konnte nicht sicher abgeschlossen werden. Keine zusätzliche Abbuchung als Reparatur auslösen.";await this.store.persist().catch(()=>{});
        this.logger.error(`Kalenderabrechnung ${o.id}: Abgleich erforderlich.`);
      }
    }finally{this.running=false;}
  }
  private async review(o:NetworkOrderRecord,message:string){o.sepa!.status="review";o.sepa!.error=message;await this.store.persist();}
  private async orderTick(o:NetworkOrderRecord,today:string,now:Date){
    const s=o.sepa!,plan=s.calendarPlan!;
    // Historical reversals continue to sync even when signup/collection switches are off.
    for(const c of await this.ledger.collections(o.id))if(c.intent_id)await this.syncIntent(c.intent_id,c.id);
    // Keep historical payment/refund reconciliation, but never create another
    // invoice or debit from a contract already replaced by an agreed package.
    if(await this.ledger.replacementOrder(o.id))return;
    if(o.cityExpansion&&!(await this.ledger.expansionCanCollect(o.id)))return;
    if(process.env.STRIPE_SEPA_COLLECTIONS_ENABLED!=="true"||o.status!=="accepted"||["review","cancelled","completed","payment_failed"].includes(s.status)||!s.mandateId||!s.customerId||!s.paymentMethodId)return;
    const membership=this.store.networkMemberships.find(m=>m.id===o.membershipId),network=this.store.networks.get(o.networkId);
    if(!membership||membership.status!=="active"||membership.complimentaryAccess||membership.centrallyFunded||network?.status!=="active"||network.settings.memberPaymentModel==="network")return;
    const mandate=await stripeRequest("/mandates/"+encodeURIComponent(s.mandateId));
    if(mandate.status!=="active"||idOf(mandate.payment_method)!==s.paymentMethodId){await this.review(o,"SEPA-Mandat nicht mehr aktiv");return;}
    if(!s.mandateReference||!s.creditorId||!s.bankLast4)throw new ServiceUnavailableException("SEPA-Rechnungsangaben fehlen.");
    for(const group of plan.collections){
      if(group.invoiceOn>today)continue;
      const existing=(await this.ledger.collections(o.id)).find(c=>c.collection_key===group.key);
      const lastUntil=plan.periods.filter(p=>group.periodKeys.includes(p.key)).at(-1)!.until;
      if(!existing&&today>=lastUntil){await this.review(o,"Abrechnungszeitraum verpasst. Vor einem Einzug manuell prüfen.");return;}
      const earliest=addCalendarDays(today,2),collectOn=group.collectOn<earliest?earliest:group.collectOn;
      const c=await this.ledger.collection(o.id,group.key,{periodKeys:group.periodKeys,grossCents:group.grossCents,collectOn});
      if(c.status==="review"){await this.review(o,"Einzug muss manuell geprüft werden");return;}
      for(const key of c.payload.periodKeys){
        const row=await this.ledger.invoice(o.id,key,number=>calendarInvoiceData(o,key,number,today,{mandateReference:s.mandateReference!,creditorId:s.creditorId!,last4:s.bankLast4!,collectOn:c.payload.collectOn}));
        if(row.status==="mailing"&&row.mail_started_at&&now.getTime()-new Date(row.mail_started_at).getTime()<120_000)return;
        if(row.status==="review"||row.status==="mailing"){await this.review(o,"Rechnungsversand unklar. Vor einem Einzug beim Mailanbieter prüfen.");return;}
        if(row.status!=="sent"){
          const bytes=row.pdf_base64?Buffer.from(row.pdf_base64,"base64"):await zugferdInvoice(row.payload);
          if(!row.pdf_base64)await this.ledger.savePdf(row.id,bytes);
          if(await this.ledger.claimMail(row.id)){
            try{if(row.payload.prepaidCents)await this.mail.sendPrepaidInvoice(o.invoiceEmail,row.number,row.payload.dueOn,bytes,row.payload.order.grossCents!-row.payload.prepaidCents);else await this.mail.sendInvoice(o.invoiceEmail,row.number,row.payload.dueOn,bytes,"sepa");await this.ledger.mailSent(row.id);}
            catch{await this.ledger.invoiceReview(row.id,"Versandstatus unklar. Vor erneutem Versand prüfen.");await this.review(o,"Rechnungsversand muss geprüft werden");return;}
          }
        }
      }
      const invoices=(await this.ledger.invoices(o.id)).filter(i=>c.payload.periodKeys.includes(i.period_key));
      if(invoices.length!==c.payload.periodKeys.length||invoices.some(i=>i.status!=="sent"))continue;
      if(invoices.reduce((sum,i)=>sum+(i.payload.order.grossCents||0)-(i.payload.prepaidCents||0),0)!==c.payload.grossCents)throw new BadRequestException("Einzug und Rechnungen stimmen nicht überein.");
      if(c.payload.grossCents===0){await this.ledger.collectionStatus(c.id,"paid");continue;}
      if(c.intent_id||c.payload.collectOn>today)continue;
      if(c.attempted_at){
        if(now.getTime()-new Date(c.attempted_at).getTime()<120_000)continue;
        const list=await stripeRequest("/payment_intents?customer="+encodeURIComponent(s.customerId)+"&limit=100");
        const matches=(list.data||[]).filter((p:any)=>p.metadata?.portal_app===STRIPE_PORTAL_APP&&p.metadata?.portal_collection===c.id);
        if(list.has_more||matches.length!==1){await this.ledger.collectionStatus(c.id,"review","Unklarer Einzugsstatus; nicht erneut abbuchen");await this.review(o,"Einzugsstatus unklar. Stripe vor erneutem Einzug prüfen.");return;}
        await this.ledger.saveIntent(c.id,matches[0].id);await this.syncIntent(matches[0].id,c.id);continue;
      }
      if(c.payload.grossCents<50||c.payload.grossCents>1_000_000)throw new BadRequestException("SEPA-Einzugsgrenze überschritten");
      if(!await this.ledger.claimIntent(c.id))continue;
      const pi=await stripeRequest("/payment_intents",{amount:String(c.payload.grossCents),currency:"eur",customer:s.customerId,payment_method:s.paymentMethodId,mandate:s.mandateId,confirm:"true",off_session:"true","payment_method_types[0]":"sepa_debit",description:`unternehmer-netzwerke.de · ${invoices.map(i=>i.number).join(", ")}`,"metadata[portal_app]":STRIPE_PORTAL_APP,"metadata[portal_order]":o.id,"metadata[portal_collection]":c.id},"calendar-"+c.id);
      await this.ledger.saveIntent(c.id,pi.id);await this.syncIntent(pi.id,c.id);
    }
    await this.summary(o);s.lastSyncedAt=now.toISOString();s.lastSyncError=undefined;await this.store.persist();
  }
  async syncIntent(intentId:string,collectionId=""):Promise<boolean>{
    if(!this.ledger.ready)throw new ServiceUnavailableException("Zahlungszuordnung wird vorbereitet.");
    const row=await this.ledger.byIntentOrId(intentId,collectionId);if(!row)return false;
    const o=this.store.networkOrders.get(row.order_id);if(!o?.sepa?.calendarPlan)return false;
    const p=await stripeRequest("/payment_intents/"+encodeURIComponent(intentId)+"?expand%5B%5D=latest_charge");
    // Stripe detaches a failed payment method from the intent; its canonical failure retains the attempted method.
    const attemptedMethod=idOf(p.payment_method)||(p.status==="requires_payment_method"?idOf(p.last_payment_error?.payment_method):"");
    if(p.metadata?.portal_app!==STRIPE_PORTAL_APP||p.metadata?.portal_order!==o.id||p.metadata?.portal_collection!==row.id||idOf(p.customer)!==o.sepa.customerId||attemptedMethod!==o.sepa.paymentMethodId||p.currency!=="eur"||p.amount!==row.payload.grossCents||(p.status==="succeeded"&&p.amount_received!==row.payload.grossCents))throw new BadRequestException("Einzugszuordnung oder Betrag stimmt nicht überein.");
    if(row.intent_id&&row.intent_id!==intentId)throw new BadRequestException("Abweichende Einzugsreferenz");
    await this.ledger.saveIntent(row.id,intentId);
    const charge=typeof p.latest_charge==="object"?p.latest_charge:p.latest_charge?await stripeRequest("/charges/"+encodeURIComponent(p.latest_charge)):null;
    const reversed=charge&&(charge.refunded||charge.amount_refunded>0||charge.disputed);
    const status=reversed?"review":p.status==="succeeded"?"paid":["requires_payment_method","canceled"].includes(p.status)?"failed":"processing";
    await this.ledger.collectionStatus(row.id,status,reversed?"Rückbuchung oder Erstattung prüfen":undefined);
    if(["review","failed"].includes(status)){
      const seen=new Set<string>([o.id]);let replacementId=await this.ledger.replacementOrder(o.id);
      while(replacementId&&!seen.has(replacementId)){
        seen.add(replacementId);const replacement=this.store.networkOrders.get(replacementId);
        if(replacement?.sepa){replacement.sepa.status="review";replacement.sepa.error="Eine frühere Zahlung für die Anrechnung wurde zurückgebucht oder ist fehlgeschlagen. Vor weiteren Einzügen prüfen.";}
        if(seen.size>100)throw new BadRequestException("Die Abfolge der Stadtbuchungen muss geprüft werden.");
        replacementId=await this.ledger.replacementOrder(replacementId);
      }
    }
    await this.summary(o);await this.store.persist();return true;
  }
  async event(type:string,value:any){
    if(type.startsWith("payment_intent."))return value.metadata?.portal_app===STRIPE_PORTAL_APP?this.syncIntent(value.id,String(value.metadata?.portal_collection||"")):false;
    if(["charge.refunded","charge.dispute.created"].includes(type)){
      const charge=await stripeRequest("/charges/"+encodeURIComponent(type==="charge.refunded"?value.id:idOf(value.charge)));
      return idOf(charge.payment_intent)?this.syncIntent(idOf(charge.payment_intent)):false;
    }
    return false;
  }
  private async summary(o:NetworkOrderRecord){
    const s=o.sepa!,rows=await this.ledger.collections(o.id),plan=s.calendarPlan!;
    const paid=rows.filter(c=>c.status==="paid").reduce((n,c)=>n+c.payload.grossCents,0);
    if(s.error||rows.some(c=>c.status==="review")){s.status="review";o.paymentStatus="open";o.paidAt=null;}
    else if(rows.some(c=>c.status==="failed")){s.status="payment_failed";o.paymentStatus="overdue";o.paidAt=null;}
    else if(rows.length===plan.collections.length&&paid+(o.cityExpansion?.creditGrossCents||0)===plan.grossCents){s.status="completed";o.paymentStatus="paid";o.paidAt=o.paidAt||new Date().toISOString();}
    else {if(s.status!=="cancelled")s.status=rows.some(c=>["creating","processing"].includes(c.status))?"collecting":"active";o.paymentStatus="open";o.paidAt=null;}
  }
}
