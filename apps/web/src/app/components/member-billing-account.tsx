"use client";
import { NetworkText } from "./network-text-editor";
import { useEffect, useState, type FormEvent } from "react";
import { getPortalSession, portalRequest } from "../lib/portal-api";
import { useNetworkAccess } from "./network-shell";
import { AccountIcon } from "./account-icon";
import { MemberContributionField } from "./member-contribution-field";
import { type ContributionOffer } from "../lib/member-contribution";
import { CalendarInvoices } from "./calendar-invoices";
import type { CalendarSepaPlan } from "../lib/calendar-sepa";
type Order = {
  cityReplacedBy?:string;
  cityExpansion?:{creditGrossCents:number;state:string};
  paymentPlan?:"sepa_monthly";
  sepa?:{status:string;monthlyGrossCents:number;calendarPlan?:CalendarSepaPlan;invoices:{id:string;status:string;amount:number;created:number;url?:string}[]};
  cityPackage?:{nationwide:boolean;networkNames:string[]};
  launchPromotion?:{id:string;slot:number;limit?:number;paidFrom:string};
  hasPdf?:boolean;paymentStatus?:string;paidAt?:string;id:string;monthlyNetCents:number;grossCents:number;
  minimumTermMonths:number;serviceStartsAt:string;serviceEndsAt:string;
  invoiceReference?:string|null;invoiceSentAt?:string|null;
  billingPolicy?:{freeUntil:string|null;invoiceDate:string;paymentDueDate:string};
};
type Offer = {includedInCityPackage?:string;contribution?:ContributionOffer;annualNetCents:number;vatCents:number;networkName?:string;monthlyNetCents:number;grossCents:number;months:number;centrallyFunded:boolean;complimentaryAccess?:boolean;
  billing:{version:string;freeUntil:string|null;paidFrom:string|null;paidThrough:string|null;automaticInvoices:boolean}|null};
const money=(n:number)=>(n/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
const date=(v?:string|null)=>{
  if(!v)return "–";
  const d=new Date(v.length===10?v+"T12:00:00Z":v);
  return Number.isNaN(d.getTime())?"–":d.toLocaleDateString("de-DE",{timeZone:"Europe/Berlin"});
};
const lastDay=(v:string)=>Number.isFinite(Date.parse(v))?date(new Date(Date.parse(v)-1).toISOString()):"–";
export function MemberBillingAccount({historyNetwork}: {historyNetwork?:{id:string;name:string}}={}) {
  const access=useNetworkAccess(),[orders,setOrders]=useState<Order[]>([]),[baseOffer,setOffer]=useState<Offer|null>(null),
    [networks,setNetworks]=useState<{id:string;name:string}[]>([]),[notice,setNotice]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const selectedCents=baseOffer?.contribution?.minimumMonthlyNetCents??null;
  const offer=baseOffer;
  const networkId=access?.networkId||historyNetwork?.id;
  const name=historyNetwork?.name||access?.networkName||offer?.networkName;
  async function load(){
    const token=getPortalSession();
    if(!token){setNotice("Bitte melde dich erneut an.");setLoading(false);return;}
    setLoading(true);
    try{
      if(networkId) {
        const [items,quote]=await Promise.all([
          portalRequest<Order[]>("/networks/"+networkId+"/my-billing",{token}),
          access?.networkId?portalRequest<Offer>("/networks/"+networkId+"/billing-offer",{token}).catch(()=>null):Promise.resolve(null)
        ]);
        setOrders(items);setOffer(quote);
      } else setNetworks(await portalRequest("/networks/account/billing-history/networks",{token}));
    }catch(e){setNotice(e instanceof Error?e.message:"Deine Mitgliedschaft konnte nicht geladen werden.");}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[networkId]);
  async function accept(e:FormEvent<HTMLFormElement>,o:Order){
    e.preventDefault();if(!offer?.billing || (offer.contribution && selectedCents===null))return;setBusy(true);setNotice("");
    try{
      await portalRequest("/networks/"+networkId+"/my-billing/"+encodeURIComponent(o.id)+"/accept-policy",{token:getPortalSession()||"",body:{
        acceptedBillingVersion:offer.billing.version,acceptedMonthlyNetCents:offer.monthlyNetCents,termsAccepted:true,
        ...(offer.contribution?{acceptedContributionVersion:offer.contribution.version}:{}),
        authorityConfirmed:true,paymentObligationAccepted:true,pdfInvoiceAccepted:true
      }});
      await load();setNotice("Die neuen Abrechnungsbedingungen wurden bestätigt.");
    }catch(e){setNotice(e instanceof Error?e.message:"Umstellung fehlgeschlagen.");}finally{setBusy(false);}
  }
  async function download(o:Order){
    setBusy(true);setNotice("");
    try{
      const pdf=await portalRequest<{base64:string;number:string}>("/networks/"+networkId+"/my-billing/"+encodeURIComponent(o.id)+"/pdf",{token:getPortalSession()||""});
      const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(pdf.base64),c=>c.charCodeAt(0))],{type:"application/pdf"}));
      const a=document.createElement("a");a.href=url;a.download=pdf.number+".pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setNotice("Rechnung konnte nicht geladen werden. Bitte versuche es erneut.");}finally{setBusy(false);}
  }
  async function mandate(o:Order){
    setBusy(true);setNotice("");
    try{
      const {url}=await portalRequest<{url:string}>(`/payments/orders/${encodeURIComponent(o.id)}/sepa-checkout`,{token:getPortalSession()||"",body:{}});
      const target=new URL(url);
      if(target.protocol!=="https:"||target.hostname!=="checkout.stripe.com")throw new Error("Ungültige Zahlungsadresse.");
      window.location.assign(target.href);
    }catch(e){setNotice(e instanceof Error?e.message:"Mandat konnte nicht geöffnet werden.");}finally{setBusy(false);}
  }
  function orderCard(o:Order){
    const free=!!o.launchPromotion||o.grossCents===0,expired=Number.isFinite(Date.parse(o.serviceEndsAt))&&Date.parse(o.serviceEndsAt)<=Date.now();
    const paid=o.paymentStatus==="paid",overdue=o.paymentStatus==="overdue";
    const monthly=o.paymentPlan==="sepa_monthly"&&o.sepa;
    const sepaLabel=monthly?({mandate_pending:"Mandat ausstehend",collecting:"Mandat erfasst · Einzug in Bearbeitung",active:"Monatliche Lastschrift aktiv",payment_failed:"Lastschrift fehlgeschlagen",cancelled:"Lastschrift beendet",completed:"Alle Mitgliedsbeiträge bezahlt",review:"Zahlung wird geprüft"} as Record<string,string>)[monthly.status]:null;
    return <article key={o.id} className="accountOrder">
      {o.cityReplacedBy&&<p className="accountMuted">Diese frühere Buchung wurde mit deiner bestätigten Stadtnetzwerk-Erweiterung abgelöst. Die ursprünglichen Belege bleiben erhalten. Daraus werden keine weiteren Mitgliedsbeiträge eingezogen.</p>}
      {!!o.cityExpansion?.creditGrossCents&&<p className="accountMuted">Angerechnetes Guthaben: {money(o.cityExpansion.creditGrossCents)}. Die einzelnen Korrekturbelege findest du unter „Deine Stadtnetzwerk-Buchungen“; die Anrechnung steht auch auf den Monatsrechnungen.</p>}
      <div className="accountOrderTop"><div><h3>{free?"Kostenlose Mitgliedschaft":"Deine Netzwerknutzung"}</h3><p>{o.launchPromotion?"Herzlichen Glückwunsch zu deiner kostenlosen Startmitgliedschaft.":o.minimumTermMonths+" Monate · alle gebuchten Netzwerkfunktionen"}</p></div>
        <span className={"accountBadge "+(expired?"":free||paid?"positive":overdue?"overdue":"attention")}>{expired?"Abgelaufen":sepaLabel|| (free?"Kostenlos":paid?"Gezahlt":overdue?"Überfällig":"Zahlung offen")}</span></div>
      {o.cityPackage&&<p>{o.cityPackage.nationwide?"Bundesweiter Zugang zu allen Stadtnetzwerken":`Gebuchte Stadtnetzwerke: ${o.cityPackage.networkNames.join(", ")}`}. Vereins- und geschlossene Netzwerke sind nicht enthalten.</p>}
      <dl className="accountOrderFacts">
        <div><dt>Deine Laufzeit</dt><dd>{date(o.serviceStartsAt)} – {lastDay(o.serviceEndsAt)}<small>{o.minimumTermMonths} Monate</small></dd></div>
        <div><dt>{free?"Dein Beitrag":"Gesamtbeitrag"}</dt><dd>{money(o.grossCents)}<small>{free?"Kostenlose Mitgliedschaft":"inklusive 19 % MwSt."}</small></dd></div>
        <div><dt>{free?"Nutzung":"Monatspreis"}</dt><dd>{free?o.minimumTermMonths+" Monate frei":money(o.monthlyNetCents)}<small>{free?"Keine Zahlung erforderlich":"netto pro Monat"}</small></dd></div>
      </dl>
      {!free&&o.billingPolicy?.freeUntil&&<p className="accountMuted">Kostenlos bis einschließlich {date(o.billingPolicy.freeUntil)}.</p>}
      {monthly?<div className="accountInvoiceRow"><div>
        <p>{money(monthly.monthlyGrossCents)} inklusive Umsatzsteuer monatlich per SEPA</p>
        <small>{monthly.calendarPlan?"Kalendermonate · erster und letzter Monat anteilig · Einstieg plus nächster voller Monat gemeinsam. Danach Einzugsauftrag am letzten Freitag für den Folgemonat. Bankbearbeitung kann die Kontobelastung verschieben.":`Monatliche Mitgliedsbeiträge · ${o.minimumTermMonths} Monate Laufzeit`} · keine monatliche Kündigung · keine zusätzliche Jahresrechnung.</small>
        {monthly.calendarPlan&&<CalendarInvoices orderId={o.id} refreshKey={monthly.status+o.paymentStatus}/>}
        {monthly.status==="mandate_pending"&&<p>Bitte das Mandat innerhalb von 24 Stunden nach Buchung direkt bei Stripe erteilen. Eine Rückkehr von der Zahlungsseite ist noch keine Zahlungsbestätigung.</p>}
        <ul>{monthly.invoices.map(i=><li key={i.id}>{date(new Date(i.created*1000).toISOString())} · {money(i.amount)} · {i.status==="paid"?"Bezahlt":i.status==="review"?"In Prüfung":"Zahlung fehlgeschlagen"}{i.url&&/^https:\/\/invoice\.stripe\.com\//.test(i.url)&&<> · <a href={i.url} target="_blank" rel="noopener noreferrer">Rechnung bei Stripe öffnen</a></>}</li>)}</ul>
      </div>{monthly.status==="mandate_pending"&&<button type="button" className="accountButton" disabled={busy} onClick={()=>void mandate(o)}>SEPA-Mandat erteilen</button>}<button type="button" className="accountButton secondary" disabled={busy} onClick={()=>void load()}>Zahlungsstatus aktualisieren</button></div>:<div className="accountInvoiceRow"><div>
        <p>{free?"Keine Rechnung erforderlich":o.invoiceReference?"Rechnung "+o.invoiceReference:"Rechnung noch nicht erstellt"}</p>
        {!free&&<small>{o.invoiceSentAt?"Versendet am "+date(o.invoiceSentAt):o.billingPolicy?.invoiceDate?"Versand geplant: "+date(o.billingPolicy.invoiceDate):"Deine Rechnung wird hier bereitgestellt."}{o.billingPolicy?.paymentDueDate?" · Zahlbar bis "+date(o.billingPolicy.paymentDueDate):""}</small>}
        {!free&&paid&&o.paidAt&&<small>Bezahlt am {date(o.paidAt)}</small>}
      </div>{o.hasPdf&&<button type="button" className="accountButton secondary" disabled={busy} onClick={()=>void download(o)}><AccountIcon name="download"/>Rechnung herunterladen</button>}</div>}
    </article>;
  }
  if(!networkId&&networks.length)return <div className="accountBillingList">{networks.map(n=><MemberBillingAccount key={n.id} historyNetwork={n}/>)}</div>;
  return <section className="accountPanel">
    <header className="accountPanelHeader"><span className="accountPanelIcon"><AccountIcon name="receipt"/></span><div><h3><NetworkText id="ui.account.membership.network-name">{name||"Deine Mitgliedschaften"}</NetworkText></h3><p>Laufzeit und Abrechnung deines Zugangs.</p></div></header>
    {notice&&<div className="accountPanelBody"><p className="accountNotice" role="status">{notice}</p><button type="button" className="accountButton secondary" onClick={()=>void load()}>Erneut laden</button></div>}
    {loading?<div className="accountEmpty" role="status"><p>Mitgliedschaft wird geladen …</p></div>:orders.length?<>
      {orderCard(orders[0])}
      {orders.length>1&&<details className="accountHistory"><summary>Frühere Buchungen ({orders.length-1})</summary>{orders.slice(1).map(orderCard)}</details>}
      {offer?.billing&&!offer.centrallyFunded&&!orders[0].paymentPlan&&!orders[0].billingPolicy&&!orders[0].invoiceReference&&orders[0].paymentStatus!=="paid"&&<details className="accountAgreement"><summary>Neue Abrechnungsvereinbarung ansehen</summary><form className="accountForm" onSubmit={e=>void accept(e,orders[0])}>
        <h3>Freiwillige Umstellung</h3><p>{money(offer.monthlyNetCents)} netto pro Monat × {offer.months} Monate · {money(offer.grossCents)} inklusive MwSt.</p>
        {offer.contribution && <MemberContributionField minimum={offer.contribution.minimumMonthlyNetCents}/>}
        {offer.billing.freeUntil&&<p>Kostenlos bis {date(offer.billing.freeUntil)}. Rechnung 15 Tage vor Ende der kostenlosen Nutzung, zahlbar innerhalb von 14 Tagen. Bei späterer Zustimmung nach Bestätigung.</p>}
        {offer.billing.paidFrom&&offer.billing.paidThrough&&<p>Leistungszeitraum: {date(offer.billing.paidFrom)} – {date(offer.billing.paidThrough)}.</p>}
        <label className="accountConsent"><input key={offer.monthlyNetCents} type="checkbox" required/><span>Ich bin zur Buchung für mein Unternehmen berechtigt und stimme dem Gesamtpreis, den <a href="/agb" target="_blank" rel="noopener noreferrer">AGB</a> und dem Rechnungsversand als E-Rechnung mit PDF-Darstellung zu. Meine bestehende Buchung wird erst nach dieser Bestätigung umgestellt.</span></label>
        <button className="accountButton" disabled={busy||!!access?.readOnly|| (!!offer.contribution && selectedCents===null)}>Vereinbarung verbindlich bestätigen</button>
      </form></details>}
    </>:!notice&&<div className="accountEmpty"><span className="accountPanelIcon"><AccountIcon name="receipt"/></span><h3>{offer?.includedInCityPackage?"In deinem Stadtnetzwerk-Paket enthalten":offer?.complimentaryAccess?"Dein Zugang ist beitragsfrei":offer?.centrallyFunded?"Dein Netzwerk übernimmt die Kosten":"Keine persönlichen Buchungen"}</h3><p>{offer?.includedInCityPackage?`Die gemeinsame Buchung und Rechnung findest du bei ${offer.includedInCityPackage}. Für diese Stadt wird keine zusätzliche Rechnung erstellt.`:offer?.complimentaryAccess||offer?.centrallyFunded?"Für diesen Zugang gibt es keine persönliche Rechnung.":"Sobald eine Mitgliedschaft gebucht ist, findest du hier deine Laufzeit und die zugehörigen Rechnungen."}</p></div>}
  </section>;
}
