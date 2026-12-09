import {BadRequestException,ConflictException,ForbiddenException,Injectable,NotFoundException,ServiceUnavailableException,Optional,OnModuleInit,OnApplicationShutdown,Logger} from "@nestjs/common";
import {createHash,randomUUID} from "node:crypto";
import {AuthService} from "../auth/auth.service";
import {PortalStore} from "../core/portal.store";
import type {NetworkOrderRecord} from "../core/domain";
import {contributionPolicy} from "../networks/member-contribution";
import {availableCityNetworks} from "../networks/city-package";
import {cityNetwork} from "../networks/city-networks";
import {cityExpansionPlan,type ExistingCityBooking,type ExistingCityInvoice} from "../networks/city-expansion-plan";
import {berlinCalendarDate} from "./calendar-months";
import {CalendarLedger} from "./calendar-ledger";
import {CityExpansionLedger,type ExpansionPayload,type ExpansionRow} from "./city-expansion-ledger";
import {allocateExpansionCredit,expansionCreditDocument} from "./expansion-credit";
import {stripeSepaConfigured,SEPA_TERMS} from "./sepa-policy";
import {cityPackagePlan} from "../networks/city-package";
import {annualOrder} from "../networks/annual-membership";
import {reconcileCityMembers} from "../networks/city-member-access";
import {EmailService} from "../auth/email.service";
import {zugferdInvoice} from "../networks/zugferd-invoice";
import type {InvoiceData} from "../networks/invoice-document";

/** Durable expansion workflow. Quotes and pending mandates grant no access.
 * A validated mandate and atomic billing cutover precede membership activation. */
@Injectable()
export class CityExpansionService implements OnModuleInit,OnApplicationShutdown {
  private expansions:CityExpansionLedger;private timer?:ReturnType<typeof setInterval>;private recovering=false;private working=new Set<string>();
  constructor(private store:PortalStore,private auth:AuthService,private ledger:CalendarLedger,@Optional() expansions?:CityExpansionLedger,@Optional() private mail?:EmailService){this.expansions=expansions||new CityExpansionLedger(ledger);}
  onModuleInit(){if(process.env.NODE_ENV!=="test"){this.timer=setInterval(()=>{void this.recover().catch(()=>Logger.warn("Stadtbuchungen können derzeit nicht abgeglichen werden. Es werden keine zusätzlichen Einzüge als Reparatur ausgelöst.","CityExpansionService"));},30_000);this.timer.unref();}}
  onApplicationShutdown(){if(this.timer)clearInterval(this.timer);}
  private enabled(){return process.env.CITY_EXPANSION_ENABLED==="true"&&stripeSepaConfigured()&&this.ledger.ready;}
  private billingDate(value:string|null|undefined){
    try{if(!value||!Number.isFinite(Date.parse(value)))throw Error();return berlinCalendarDate(value);}
    catch{throw new ConflictException("Die Laufzeit einer bestehenden Buchung muss geprüft werden.");}
  }

  private companyRoot(id:string){
    const seen=new Set<string>();let current=id;
    while(true){
      if(seen.has(current)||seen.size>20)throw new ConflictException("Die Unternehmenszuordnung muss geprüft werden.");
      seen.add(current);const org=this.store.organizations.get(current);
      if(!org)throw new NotFoundException("Unternehmen nicht gefunden.");
      if(!org.cityProfileSourceId)return current;
      current=org.cityProfileSourceId;
    }
  }
  private context(header:string|undefined,sourceMembershipId?:string){
    const user=this.auth.authenticate(header);
    if(user.visitorNetworkId||!user.emailVerifiedAt||user.accountRole==="platform_admin")
      throw new ForbiddenException("Zusätzliche Stadtnetzwerke können nur mit einem bestätigten Mitgliedszugang gebucht werden.");
    const members=this.store.networkMemberships.filter(m=>m.userId===user.id&&m.status==="active"&&m.role!=="visitor"&&this.store.networks.get(m.networkId)?.status==="active");
    const roots=members.filter(m=>!m.cityAccess);
    let source=sourceMembershipId?members.find(m=>m.id===sourceMembershipId):roots.length===1?roots[0]:undefined;
    if(!source)throw new NotFoundException("Bitte einen eigenen aktiven Mitgliedszugang als Unternehmen auswählen.");
    const seen=new Set<string>();
    while(source.cityAccess){
      if(seen.has(source.id))throw new ConflictException("Die Zugangszuordnung muss geprüft werden.");
      seen.add(source.id);const parent=members.find(m=>m.id===source!.cityAccess!.sourceMembershipId);
      if(!parent)throw new ForbiddenException("Der ursprüngliche Mitgliedszugang ist nicht aktiv.");
      source=parent;
    }
    const companyId=this.companyRoot(source.organizationId),company=this.store.organizations.get(companyId)!;
    const companyMembers=members.filter(m=>this.companyRoot(m.organizationId)===companyId);
    const today=berlinCalendarDate(new Date());
    const orders=[...this.store.networkOrders.values()].filter(o=>o.kind==="member_annual"&&o.status==="accepted"&&o.orderedByUserId===user.id&&o.monthlyNetCents>0&&(o.grossCents||0)>0&&!o.launchPromotion&&cityNetwork(this.store.networks.get(o.networkId)?.slug||"")&&o.organizationId&&(o.cityExpansion?.sourceCompanyId||this.companyRoot(o.organizationId))===companyId&&this.billingDate(o.serviceEndsAt)>today);
    const allCityMemberships=this.store.networkMemberships.filter(m=>m.userId===user.id&&cityNetwork(this.store.networks.get(m.networkId)?.slug||""));
    const blocked=allCityMemberships.filter(m=>m.status!=="active"&&!(m.status==="left"&&m.cityAccess?.managedInactive)).map(m=>this.store.networks.get(m.networkId)!.slug);
    const paidSlugs=new Set(orders.flatMap(o=>o.cityPackage?.nationwide?availableCityNetworks(this.store).map(n=>n.slug):o.cityPackage?.selectedSlugs||[this.store.networks.get(o.networkId)!.slug]));
    const freeSlugs=new Set(companyMembers.filter(m=>cityNetwork(this.store.networks.get(m.networkId)?.slug||"")&&
      (m.cityAccess?["premium","club_city"].includes(m.cityAccess.reason):m.complimentaryAccess||m.centrallyFunded||m.role==="network_admin")&&
      !paidSlugs.has(this.store.networks.get(m.networkId)!.slug)).map(m=>this.store.networks.get(m.networkId)!.slug));
    return {user,source,company,companyId,today,orders,blocked,paidSlugs,freeSlugs};
  }

  sources(header:string|undefined){
    const user=this.auth.authenticate(header);
    if(user.visitorNetworkId||!user.emailVerifiedAt||user.accountRole==="platform_admin")throw new ForbiddenException("Bitte einen bestätigten Mitgliedszugang verwenden.");
    return this.store.networkMemberships.filter(m=>m.userId===user.id&&m.status==="active"&&!m.cityAccess&&m.role!=="visitor"&&this.store.networks.get(m.networkId)?.status==="active")
      .map(m=>({membershipId:m.id,networkId:m.networkId,company:this.store.organizations.get(m.organizationId)?.displayName||this.store.organizations.get(m.organizationId)?.legalName||"Unternehmen",network:this.store.networks.get(m.networkId)!.name}));
  }

  options(header:string|undefined,sourceMembershipId?:string){
    const c=this.context(header,sourceMembershipId);
    return {sourceMembershipId:c.source.id,companyName:c.company.displayName||c.company.legalName,
      cities:availableCityNetworks(this.store).map(n=>({...n,status:c.blocked.includes(n.slug)?"blocked" as const:c.paidSlugs.has(n.slug)?"booked" as const:c.freeSlugs.has(n.slug)?"included" as const:"available" as const})),
      // The write-side stays closed until replacement, credit documents and
      // mandate handover have passed the full end-to-end acceptance tests.
      bookingEnabled:this.enabled(),
      billingDefaults:{legalName:c.company.legalName,invoiceContact:c.company.networkProfile?.contactName||[c.user.firstName,c.user.lastName].filter(Boolean).join(" "),invoiceEmail:c.user.email,invoiceStreet:c.company.networkProfile?.street||"",invoicePostalCode:c.company.networkProfile?.postalCode||"",invoiceCity:c.company.networkProfile?.city||"",invoiceCountry:"DE"},
    };
  }

  private revision(o:NetworkOrderRecord){
    return createHash("sha256").update(JSON.stringify({id:o.id,status:o.status,membershipId:o.membershipId,organizationId:o.organizationId,scope:o.cityPackage,
      start:o.serviceStartsAt,end:o.serviceEndsAt,price:o.monthlyNetCents,gross:o.grossCents,paymentStatus:o.paymentStatus,invoiceReference:o.invoiceReference,
      credit:o.cityExpansion?{grossCents:o.cityExpansion.creditGrossCents,allocations:o.cityExpansion.allocations,state:o.cityExpansion.state,quote:o.cityExpansion.acceptedQuoteHash}:null,
      sepa:o.sepa?{status:o.sepa.status,mandateId:o.sepa.mandateId,paymentMethodId:o.sepa.paymentMethodId,customerId:o.sepa.customerId}:null})).digest("hex");
  }
  async quote(header:string|undefined,input:Record<string,unknown>){
    if(!input||typeof input!=="object"||Array.isArray(input))throw new BadRequestException("Bitte eine gültige Stadtauswahl übermitteln.");
    const source=typeof input.sourceMembershipId==="string"?input.sourceMembershipId:undefined;
    const c=this.context(header,source);
    if(!Array.isArray(input.additionalCitySlugs)||!input.additionalCitySlugs.length||input.additionalCitySlugs.length>100||input.additionalCitySlugs.some(s=>typeof s!=="string"||s.length>120)||new Set(input.additionalCitySlugs).size!==input.additionalCitySlugs.length)
      throw new BadRequestException("Bitte eine eindeutige Auswahl zusätzlicher Stadtnetzwerke übermitteln.");
    const catalog=availableCityNetworks(this.store);
    if(input.additionalCitySlugs.some(s=>!catalog.some(n=>n.slug===s)))throw new BadRequestException("Nur aktive Stadtnetzwerke können hinzugebucht werden.");
    if(input.additionalCitySlugs.some(s=>c.blocked.includes(String(s))))throw new ConflictException("Für eine ausgewählte Stadt besteht eine Zugangssperre. Bitte den Betreiber kontaktieren.");
    if(input.additionalCitySlugs.some(s=>c.paidSlugs.has(String(s))))throw new BadRequestException("Ein ausgewähltes Stadtnetzwerk ist bereits gebucht.");
    if(!this.ledger.ready)throw new ServiceUnavailableException("Die Abrechnung kann derzeit nicht sicher geprüft werden. Es wurde nichts gebucht.");
    if(Array.isArray(input.additionalCitySlugs)&&input.additionalCitySlugs.some(s=>typeof s==="string"&&c.freeSlugs.has(s)))
      throw new BadRequestException("Ein ausgewählter Stadtzugang ist bereits ohne zusätzlichen Beitrag enthalten.");
    if(c.orders.some(o=>o.cityExpansion?.state==="awaiting_mandate"))throw new ConflictException("Bitte zuerst das SEPA-Mandat der bereits begonnenen Buchung abschließen.");
    const bookings:ExistingCityBooking[]=[],invoices:ExistingCityInvoice[]=[],sourceBillingFingerprints:Array<{orderId:string;kind:"calendar"|"annual";fingerprint:string}>=[],existingCreditBalances:Array<{orderId:string;grossCents:number;revision:string}>=[];
    for(const o of c.orders){
      if(await this.ledger.replacementOrder(o.id))continue;
      if(o.cityExpansion&&!(await this.ledger.expansionCanCollect(o.id)))throw new ConflictException("Die Abrechnung der vorherigen Erweiterung muss zunächst vollständig abgeschlossen oder geprüft werden.");
      const kind=o.paymentPlan==="sepa_monthly"?"calendar" as const:"annual" as const;
      const fingerprint=await this.ledger.billingFingerprint(o.id,kind);
      const from=this.billingDate(o.serviceStartsAt),until=this.billingDate(o.serviceEndsAt);
      const slug=this.store.networks.get(o.networkId)!.slug;
      bookings.push({orderId:o.id,kind:"city",citySlugs:o.cityPackage?.selectedSlugs||[slug],nationwide:!!o.cityPackage?.nationwide,from,until,revision:this.revision(o)});
      if(o.paymentPlan==="sepa_monthly"){
        if(!o.sepa?.calendarPlan)throw new ConflictException("Diese bestehende SEPA-Buchung benötigt vor einer Erweiterung eine gesonderte Abrechnungsprüfung.");
        const [rows,collections]=await Promise.all([this.ledger.invoices(o.id),this.ledger.collections(o.id)]);
        if(o.cityExpansion?.creditGrossCents){const used=rows.filter(r=>r.status==="sent").reduce((n,r)=>n+(r.payload.prepaidCents||0),0),balance=o.cityExpansion.creditGrossCents-used;if(balance<0)throw new ConflictException("Das Guthabenkonto muss geprüft werden.");if(balance)existingCreditBalances.push({orderId:o.id,grossCents:balance,revision:fingerprint});}
        if(collections.some(p=>["creating","processing","failed","review"].includes(p.status)||p.attempted_at&&!p.intent_id))
          throw new ConflictException("Für eine bestehende Buchung läuft noch ein Einzug oder eine Zahlungsprüfung. Bitte erst den Abgleich abschließen.");
        for(const row of rows){
          const p=row.payload;
          if(!p?.calendar||p.order.id!==o.id||p.order.orderedByUserId!==c.user.id)
            throw new ConflictException("Eine bestehende Rechnung ist nicht eindeutig zugeordnet.");
          const collection=collections.find(v=>v.payload.periodKeys.includes(row.period_key));
          const status=collection?.status==="paid"&&row.status==="sent"?"paid":row.status==="review"?"review":"open";
          if(status!=="paid"&&p.calendar.until<=c.today)throw new ConflictException("Es gibt eine ungeklärte frühere Monatsrechnung. Bitte vor der Erweiterung prüfen.");
          invoices.push({orderId:o.id,invoiceId:row.id,from:p.calendar.from,until:p.calendar.until,netCents:p.order.annualNetCents!,vatCents:p.order.vatCents!,grossCents:p.order.grossCents!,status});
        }
      }else{
        const rows=await this.ledger.annualInvoicesForExpansion(o.id);
        if(rows.length!==1||o.paymentStatus!=="paid")throw new ConflictException("Die bestehende Jahresbuchung muss vor der Erweiterung anhand ihrer Rechnung abgeglichen werden.");
        const row=rows[0];let p:typeof row.payload;
        try{p=typeof row.payload==="string"?JSON.parse(row.payload):row.payload;}catch{throw new ConflictException("Die Bestandsrechnung kann nicht sicher gelesen werden.");}
        if(typeof p==="string"||!p?.order||p.order.id!==o.id||p.order.orderedByUserId!==c.user.id||row.status!=="sent")
          throw new ConflictException("Die Bestandsrechnung ist nicht eindeutig zugeordnet.");
        invoices.push({orderId:o.id,invoiceId:row.id,from:berlinCalendarDate(p.order.serviceStartsAt!),until:berlinCalendarDate(p.order.serviceEndsAt!),netCents:p.order.annualNetCents!,vatCents:p.order.vatCents!,grossCents:p.order.grossCents!,status:"paid"});
      }
      if(await this.ledger.billingFingerprint(o.id,kind)!==fingerprint)throw new ConflictException("Der Zahlungsstatus hat sich geändert. Bitte erneut prüfen.");
      sourceBillingFingerprints.push({orderId:o.id,kind,fingerprint});
    }
    const plan=cityExpansionPlan({accountId:c.user.id,startsOn:c.today,activeCitySlugs:availableCityNetworks(this.store).map(n=>n.slug),additionalCitySlugs:input.additionalCitySlugs,
      blockedCitySlugs:[...new Set(c.blocked)],existingBookings:bookings,existingInvoices:invoices,existingCreditBalances});
    const policyVersions=plan.coveredSlugs.map(slug=>{
      const n=[...this.store.networks.values()].find(v=>v.slug===slug)!;
      const p=contributionPolicy(n),b=n.settings.memberBilling;
      if(!p||p.minimumMonthlyNetCents!==990||(b?.months||12)!==12||b?.freeUntil||b?.paidFrom||b?.paidThrough||n.settings.launchPromotion?.enabled&&n.settings.launchPromotion.freeMonths>0)
        throw new ConflictException("Für eine ausgewählte Stadt gelten abweichende Konditionen. Bitte die Buchung vorab prüfen lassen.");
      return {slug,settings:n.settings};
    });
    const quoteHash=createHash("sha256").update(JSON.stringify([plan.quoteHash,c.source.id,c.companyId,c.company.legalName,policyVersions,sourceBillingFingerprints])).digest("hex");
    return {...plan,quoteHash,sourceMembershipId:c.source.id,companyName:c.company.displayName||c.company.legalName,sourceBillingFingerprints,bookingEnabled:this.enabled()&&plan.refundGrossCents===0};
  }
  async bookings(header:string|undefined){
    const u=this.auth.authenticate(header);if(!this.ledger.ready)throw new ServiceUnavailableException("Buchungsübersicht derzeit nicht verfügbar.");
    return Promise.all((await this.expansions.account(u.id)).map(async r=>{
      const order=this.store.networkOrders.get(r.id),documents=r.status==="accepted"?await this.expansions.credits(r.id):[];
      const state=r.status!=="accepted"?r.status:await this.ledger.replacementOrder(r.id)?"replaced":order?.sepa?.status==="review"||documents.some(d=>d.status==="review")?"review":r.payload.quote.endsBefore<=berlinCalendarDate(new Date())?"ended":"accepted";
      return {id:r.id,state,company:r.payload.order.invoiceCompany,monthlyNetCents:r.payload.order.monthlyNetCents,creditGrossCents:r.payload.quote.creditGrossCents,startsOn:r.payload.quote.startsOn,endsBefore:r.payload.quote.endsBefore,nationwide:r.payload.quote.nationwide,networkNames:r.payload.order.cityPackage?.networkNames||[],networkSlug:this.store.networks.get(r.payload.order.networkId)?.slug,canResume:state==="prepared"&&!order?.sepa?.mandateId,credits:documents.map(d=>({id:d.id,number:d.number,grossCents:d.payload.creditNote!.creditGrossCents,downloadable:!!d.pdf_base64}))};
    }));
  }
  async creditDownload(header:string|undefined,id:string,doc:string){const u=this.auth.authenticate(header),r=await this.expansions.get(id);if(!r||r.account_id!==u.id||r.status!=="accepted")throw new NotFoundException("Korrekturbeleg nicht gefunden.");const d=(await this.expansions.credits(id)).find(v=>v.id===doc);if(!d?.pdf_base64)throw new NotFoundException("Korrekturbeleg nicht gefunden.");return {number:d.number,base64:d.pdf_base64};}
  async book(header:string|undefined,input:Record<string,unknown>){
    if(!input||typeof input!=="object"||Array.isArray(input))throw new BadRequestException("Bitte gültige Buchungsangaben übermitteln.");
    const u=this.auth.authenticate(header);if(!this.enabled())throw new ServiceUnavailableException("Die Erweiterungsbuchung ist derzeit nicht freigeschaltet.");
    const key=String(input.requestKey||"");if(!/^[A-Za-z0-9_-]{16,100}$/.test(key))throw new BadRequestException("Gültiger Buchungsschlüssel erforderlich.");
    for(const k of ["termsAccepted","authorityConfirmed","paymentObligationAccepted","pdfInvoiceAccepted","monthlyPaymentAccepted","newCommonTermAccepted"])if(input[k]!==true)throw new BadRequestException("Bitte Beitrag, neue gemeinsame Laufzeit, Berechtigung, SEPA-Zahlung und Rechnungsversand ausdrücklich bestätigen.");
    const requestHash=createHash("sha256").update(JSON.stringify(Object.fromEntries(["sourceMembershipId","additionalCitySlugs","acceptedQuoteHash","legalName","invoiceContact","invoiceEmail","invoiceStreet","invoicePostalCode","invoiceCity","invoiceCountry","invoiceVatId"].map(k=>[k,input[k]??null])))).digest("hex");
    const prior=await this.expansions.request(u.id,key);if(prior){if(prior.request_hash!==requestHash)throw new ConflictException("Dieser Buchungsschlüssel wurde bereits anders verwendet.");await this.project(prior);return {orderId:prior.id,state:prior.status};}
    const q=await this.quote(header,input);if(!q.bookingEnabled||input.acceptedQuoteHash!==q.quoteHash)throw new ConflictException("Bitte die aktuellen Konditionen und die Anrechnung erneut prüfen und bestätigen.");
    const c=this.context(header,q.sourceMembershipId);if(input.legalName!==c.company.legalName)throw new BadRequestException("Bitte den rechtlichen Namen des gewählten Unternehmens verwenden.");
    const oldAnchor=q.sourceRevisions.map(s=>this.store.networkOrders.get(s.orderId)!).map(o=>this.store.networkMemberships.find(m=>m.id===o.membershipId&&m.userId===u.id&&!m.cityAccess&&m.status==="active")).find(Boolean);
    const primary=oldAnchor?this.store.networks.get(oldAnchor.networkId)!:[...this.store.networks.values()].find(n=>n.slug===q.additionalSlugs[0])!;
    const planned=cityPackagePlan(this.store,primary,q.selectedSlugs),network=planned.network;
    const order=annualOrder(network,u.id,{...input,acceptedMonthlyNetCents:q.monthlyNetCents,acceptedContributionVersion:contributionPolicy(network)!.version,acceptedBillingVersion:network.settings.memberBilling?.version,paymentPlan:"sepa_monthly",acceptedSepaVersion:SEPA_TERMS,acceptedSepaMonthlyGrossCents:q.monthlyNetCents+Math.round(q.monthlyNetCents*.19),acceptedSepaCalendarStart:q.startsOn,acceptedSepaGrossCents:q.calendar.grossCents});
    const {calendar,allocations}=allocateExpansionCredit(q.calendar,q.creditGrossCents);order.sepa!.calendarPlan=calendar;order.cityPackage=planned.cityPackage;order.cityExpansion={sourceMembershipId:c.source.id,sourceCompanyId:c.companyId,requestKey:key,requestHash,state:"awaiting_mandate",creditGrossCents:q.creditGrossCents,allocations,acceptedQuoteHash:q.quoteHash};order.termsVersion="agb-2026-12-09-city-expansion";
    const existing=oldAnchor||this.store.networkMemberships.find(m=>m.userId===u.id&&m.networkId===primary.id);
    if(existing&&(existing.status==="suspended"||existing.status==="rejected"||this.companyRoot(existing.organizationId)!==c.companyId))throw new ConflictException("Der gewählte Stadtzugang muss vor einer Buchung geprüft werden.");
    const organizationId=existing?.organizationId||randomUUID(),membershipId=existing?.id||randomUUID();order.organizationId=organizationId;order.membershipId=membershipId;
    const organization=existing?undefined:{...structuredClone(c.company),id:organizationId,cityProfileSourceId:c.companyId,cityProfileSourceVersion:c.company.networkProfile?.updatedAt,createdAt:new Date().toISOString()};
    const payload:ExpansionPayload={quote:q,order,sourceMembershipId:c.source.id,companyId:c.companyId,sources:q.sourceBillingFingerprints,anchor:{membershipId,networkId:primary.id,organizationId,organization}};
    const receipt=await this.expansions.reserve(payload,key,requestHash);await this.project(receipt);return {orderId:receipt.id,state:receipt.status};
  }
  private async project(row:ExpansionRow){
    const p=row.payload,existing=this.store.networkOrders.get(row.id);if(!existing)this.store.networkOrders.set(row.id,structuredClone(p.order));
    if(row.status==="accepted"&&existing?.cityExpansion?.state==="accepted"&&this.store.networkMemberships.some(m=>m.id===p.anchor.membershipId))return;
    if(row.status==="expired"){const o=this.store.networkOrders.get(row.id)!;if(o.cityExpansion?.state!=="accepted"){o.status="cancelled";o.cityExpansion!.state="expired";}await this.store.persist();return;}
    if(row.status!=="accepted"){await this.store.persist();return;}
    if(existing?.cityExpansion?.state!=="accepted")this.store.networkOrders.set(row.id,structuredClone(p.order));
    for(const s of p.sources){const o=this.store.networkOrders.get(s.orderId);if(o)o.cityReplacedBy=row.id;}
    const a=p.anchor;if(a.organization&&!this.store.organizations.has(a.organizationId))this.store.organizations.set(a.organizationId,structuredClone(a.organization));
    let m=this.store.networkMemberships.find(m=>m.id===a.membershipId);
    if(m&&(m.userId!==row.account_id||m.networkId!==a.networkId||m.organizationId!==a.organizationId||["suspended","rejected"].includes(m.status)))throw new ConflictException("Der Stadtzugang wurde zwischenzeitlich geändert.");
    if(!m){m={id:a.membershipId,userId:row.account_id,networkId:a.networkId,organizationId:a.organizationId,role:"member",status:"active",invitedByUserId:null,reviewedByUserId:null,reviewedAt:new Date().toISOString(),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};this.store.networkMemberships.push(m);}
    m.status="active";m.complimentaryAccess=false;m.centrallyFunded=false;delete m.cityAccess;
    if(!this.store.memberships.some(v=>v.userId===row.account_id&&v.organizationId===a.organizationId))this.store.memberships.push({userId:row.account_id,organizationId:a.organizationId,role:"admin"});
    reconcileCityMembers(this.store,row.account_id);await this.store.persist();
  }
  async activate(id:string){
    if(this.working.has(id))return;this.working.add(id);
    try{
      const r=await this.expansions.get(id);if(!r)throw new NotFoundException("Erweiterungsbuchung nicht gefunden.");if(r.status==="accepted"){await this.project(r);await this.mailCredits(r);return;}if(r.status!=="prepared")throw new ConflictException("Die Erweiterung muss geprüft werden.");
      const o=this.store.networkOrders.get(id);if(!o?.sepa?.mandateId||!o.sepa.customerId||!o.sepa.paymentMethodId||o.cityExpansion?.acceptedQuoteHash!==r.payload.quote.quoteHash||Date.now()-Date.parse(o.submittedAt)>86_400_000)throw new ConflictException("Das neue SEPA-Mandat ist nicht vollständig zugeordnet oder die Buchung ist abgelaufen.");
      const validate=()=>{
        const user=this.store.users.get(r.account_id),source=this.store.networkMemberships.find(m=>m.id===r.payload.sourceMembershipId&&m.userId===r.account_id&&m.status==="active");
        if(!user?.emailVerifiedAt||user.visitorNetworkId||!source||this.companyRoot(source.organizationId)!==r.company_id||this.store.networks.get(source.networkId)?.status!=="active")throw new ConflictException("Der ursprüngliche Mitgliedszugang wurde geändert.");
        for(const v of r.payload.quote.sourceRevisions){const old=this.store.networkOrders.get(v.orderId);if(!old||this.revision(old)!==v.revision)throw new ConflictException("Die Bestandsbuchung wurde geändert. Es erfolgt kein zusätzlicher Einzug.");}
        const anchor=this.store.networkMemberships.find(m=>m.id===r.payload.anchor.membershipId);if(anchor&&["suspended","rejected"].includes(anchor.status))throw new ConflictException("Der Stadtzugang wurde gesperrt.");
      };validate();
      for(const credit of r.payload.quote.credits){
        const source=r.payload.sources.find(s=>s.orderId===credit.orderId)!;
        const rows=source.kind==="calendar"?await this.ledger.invoices(credit.orderId):await this.ledger.annualInvoicesForExpansion(credit.orderId);
        const raw=rows.find(v=>v.id===credit.invoiceId)?.payload;const original=typeof raw==="string"?JSON.parse(raw):raw;
        if(!original||original.order.orderedByUserId!==r.account_id)throw new ConflictException("Der Korrekturbeleg ist nicht eindeutig zugeordnet.");
        const doc=await this.expansions.credit(id,credit.invoiceId,number=>expansionCreditDocument(original,credit,number,berlinCalendarDate(new Date())));
        if(!doc.pdf_base64)await this.expansions.saveCreditPdf(doc.id,await zugferdInvoice(doc.payload));
      }
      const payload=structuredClone(r.payload);payload.order=structuredClone(o);payload.order.cityExpansion!.state="accepted";
      const committed=await this.expansions.commit(id,payload,validate);await this.project(committed);await this.mailCredits(committed);
    }catch(error){const row=await this.expansions.get(id);if(row?.status==="prepared"){await this.expansions.state(id,"review");const o=this.store.networkOrders.get(id);if(o?.cityExpansion){o.cityExpansion.state="review";o.sepa!.status="review";o.sepa!.error="Die Erweiterung muss vor der Aktivierung geprüft werden. Keine zusätzliche Abbuchung auslösen.";await this.store.persist();}}throw error;}
    finally{this.working.delete(id);}
  }
  private async mailCredits(r:ExpansionRow){
    for(const d of await this.expansions.credits(r.id)){
      if(d.status==="mailing"){if(!d.mail_started_at||Date.now()-Date.parse(d.mail_started_at)>120000)await this.expansions.mailReview(d.id);continue;}
      if(d.status!=="ready"||!this.mail||!d.pdf_base64)continue;
      if(await this.expansions.claimMail(d.id)){try{await this.mail.sendCreditNote(r.payload.order.invoiceEmail,d.number,Buffer.from(d.pdf_base64,"base64"));await this.expansions.sent(d.id);}catch{await this.expansions.mailReview(d.id);}}
    }
    if((await this.expansions.credits(r.id)).some(d=>d.status==="review")){
      const order=this.store.networkOrders.get(r.id);
      if(order?.sepa&&order.sepa.status!=="review"){
        order.sepa.status="review";order.sepa.error="Der Versand eines Korrekturbelegs muss geprüft werden. Bis zur Klärung wird kein neuer Mitgliedsbeitrag eingezogen.";
        await this.store.persist();
      }
    }
  }
  async recover(){if(this.recovering||!this.ledger.ready||!this.store.homepageReadsSafe())return;this.recovering=true;try{for(const r of await this.expansions.pending()){try{if(r.status==="prepared"&&Date.now()-Date.parse(r.payload.order.submittedAt)>86_400_000){await this.expansions.state(r.id,"expired");await this.project({...r,status:"expired"});}else{await this.project(r);if(r.status==="accepted")await this.mailCredits(r);}}catch{/* Fail closed; the receipt and old billing references remain durable. */}}}finally{this.recovering=false;}}
}
