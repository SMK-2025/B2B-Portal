"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {getPortalSession,portalRequest} from "../lib/portal-api";
import {useNetworkAccess} from "./network-shell";
import {AccountIcon} from "./account-icon";
import "./city-membership-expansion.css";

type Source={membershipId:string;networkId:string;company:string;network:string};
type City={slug:string;city:string;name:string;status:"available"|"booked"|"included"|"blocked"};
type Options={sourceMembershipId:string;companyName:string;cities:City[];bookingEnabled:boolean;billingDefaults:Record<string,string>};
type Booking={id:string;state:string;company:string;monthlyNetCents:number;startsOn:string;endsBefore:string;canResume:boolean;networkSlug?:string;credits:{id:string;number:string;grossCents:number;downloadable:boolean}[]};
type Quote={quoteHash:string;sourceMembershipId:string;companyName:string;monthlyNetCents:number;startsOn:string;endsBefore:string;nationwide:boolean;selectedSlugs:string[];coveredSlugs:string[];blockedSlugs:string[];creditGrossCents:number;remainingGrossCents:number;refundGrossCents:number;calendar:{netCents:number;vatCents:number;grossCents:number};bookingEnabled:boolean};
const money=(n:number)=>(n/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
const date=(v:string)=>new Date(v+"T12:00:00Z").toLocaleDateString("de-DE",{timeZone:"Europe/Berlin"});
const lastDate=(v:string)=>new Date(Date.parse(v+"T12:00:00Z")-86_400_000).toLocaleDateString("de-DE",{timeZone:"Europe/Berlin"});

/** Proposal UI. Until the write-side passes acceptance tests the server returns
 * bookingEnabled=false. No optimistic access activation or client-side price. */
export function CityMembershipExpansion(){
  const access=useNetworkAccess(),prefix=useId(),sequence=useRef(0);
  const requestKey=useRef<string|null>(null);
  const [step,setStep]=useState(1),[billingSummary,setBillingSummary]=useState("");
  const heading=useRef<HTMLHeadingElement>(null);
  function go(next:number){setStep(next);requestAnimationFrame(()=>{heading.current?.focus();heading.current?.scrollIntoView({block:"nearest",behavior:"smooth"});});}
  const [sources,setSources]=useState<Source[]>([]),[sourceId,setSourceId]=useState(""),[options,setOptions]=useState<Options|null>(null),
    [selected,setSelected]=useState<string[]>([]),[query,setQuery]=useState(""),[quote,setQuote]=useState<Quote|null>(null),[busy,setBusy]=useState(true),[notice,setNotice]=useState(""),[bookings,setBookings]=useState<Booking[]>([]),[pendingId,setPendingId]=useState("");
  async function loadBookings(){const value=await portalRequest<Booking[]>("/payments/city-membership/bookings",{token:getPortalSession()||""});setBookings(value);setPendingId(value.find(b=>b.state==="prepared")?.id||"");}
  async function mandate(id:string){setBusy(true);setNotice("");try{const {url}=await portalRequest<{url:string}>(`/payments/orders/${encodeURIComponent(id)}/sepa-checkout`,{token:getPortalSession()||"",body:{}});const target=new URL(url);if(target.protocol!=="https:"||target.hostname!=="checkout.stripe.com")throw Error("Ungültige Zahlungsadresse.");window.location.assign(target.href);}catch(e){setNotice(e instanceof Error?e.message:"Mandat konnte nicht geöffnet werden. Deine Buchung bleibt erhalten; bitte hier fortsetzen.");setBusy(false);}}
  async function downloadCredit(b:Booking,id:string){setBusy(true);try{const d=await portalRequest<{base64:string;number:string}>(`/payments/city-membership/bookings/${encodeURIComponent(b.id)}/credits/${encodeURIComponent(id)}`,{token:getPortalSession()||""});const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(d.base64),c=>c.charCodeAt(0))],{type:"application/pdf"})),a=document.createElement("a");a.href=url;a.download=d.number+".pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setNotice(e instanceof Error?e.message:"Beleg konnte nicht geladen werden.");}finally{setBusy(false);}}
  async function book(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!quote||!quote.bookingEnabled||pendingId)return;setBusy(true);setNotice("");const f=new FormData(e.currentTarget);requestKey.current??=crypto.randomUUID();try{const {orderId}=await portalRequest<{orderId:string}>("/payments/city-membership/book",{token:getPortalSession()||"",body:{...Object.fromEntries(f),sourceMembershipId:sourceId,additionalCitySlugs:selected,acceptedQuoteHash:quote.quoteHash,requestKey:requestKey.current,termsAccepted:f.get("agreement")==="on",authorityConfirmed:f.get("agreement")==="on",paymentObligationAccepted:f.get("agreement")==="on",newCommonTermAccepted:f.get("agreement")==="on",monthlyPaymentAccepted:f.get("sepa")==="on",pdfInvoiceAccepted:f.get("sepa")==="on"}});setPendingId(orderId);await loadBookings();await mandate(orderId);}catch(err){setNotice(err instanceof Error?err.message:"Buchung konnte nicht abgeschlossen werden.");await loadBookings().catch(()=>{});setBusy(false);}}
  async function loadOptions(id:string){
    const request=++sequence.current;setBusy(true);setNotice("");setQuote(null);setSelected([]);setOptions(null);setSourceId(id);setStep(1);requestKey.current=null;
    try{
      const token=getPortalSession();if(!token)throw Error("Bitte erneut anmelden.");
      const value=await portalRequest<Options>("/payments/city-membership/options?sourceMembershipId="+encodeURIComponent(id),{token});
      if(request===sequence.current)setOptions(value);
    }catch(e){if(request===sequence.current)setNotice(e instanceof Error?e.message:"Die Stadtauswahl konnte nicht geladen werden.");}
    finally{if(request===sequence.current)setBusy(false);}
  }
  useEffect(()=>{
    let active=true;
    async function load(){
      setBusy(true);setNotice("");
      try{
        const token=getPortalSession();if(!token)throw Error("Bitte erneut anmelden.");
        const list=await portalRequest<Source[]>("/payments/city-membership/sources",{token});
        if(!active)return;setSources(list);
        await loadBookings();if(!active)return;
        const preferred=list.find(s=>s.networkId===access?.networkId)||list[0];
        if(preferred)await loadOptions(preferred.membershipId);else setBusy(false);
      }catch(e){if(active){setNotice(e instanceof Error?e.message:"Die Mitgliedszugänge konnten nicht geladen werden.");setBusy(false);}}
    }
    void load();return()=>{active=false;sequence.current++;};
  },[access?.networkId]);
  function choose(slug:string,checked:boolean){requestKey.current=null;setQuote(null);setNotice("");setSelected(values=>checked?[...values,slug]:values.filter(v=>v!==slug));}
  const booked=options?.cities.filter(c=>c.status==="booked")||[];
  const available=options?.cities.filter(c=>c.status==="available")||[];
  const nationwide=booked.length+selected.length>=10;
  const filtered=options?.cities.filter(c=>c.city.toLocaleLowerCase("de").includes(query.toLocaleLowerCase("de")))||[];
  async function preview(){
    setBusy(true);setNotice("");setQuote(null);
    try{
      const token=getPortalSession();if(!token)throw Error("Bitte erneut anmelden.");
      setQuote(await portalRequest<Quote>("/payments/city-membership/quote",{token,body:{sourceMembershipId:sourceId,additionalCitySlugs:selected}}));
      requestKey.current=null;go(2);
    }catch(e){setNotice(e instanceof Error?e.message:"Der Beitrag konnte nicht sicher berechnet werden.");}
    finally{setBusy(false);}
  }
  if(!busy&&!sources.length&&!notice)return null;
  return <section className="accountPanel cityExpansion" aria-labelledby={prefix+"-title"}>
    <header className="accountPanelHeader"><span className="accountPanelIcon"><AccountIcon name="receipt"/></span><div><h3 id={prefix+"-title"}>In weiteren Städten vernetzen</h3><p>Weitere Stadtnetzwerke mit deinem bestehenden Zugang nutzen.</p></div></header>
    <div className="accountPanelBody">
      <div hidden={step!==1} className="cityExpansionIntro"><div><strong>Dein Unternehmen. In mehr Städten.</strong><p>9,90 € netto je Stadt und Monat. Ab zehn Städten: alle Stadtnetzwerke für 149 € netto monatlich.</p></div></div>
      {sources.length>1&&<label className="cityExpansionSource">Unternehmen und bestehender Zugang<select disabled={busy} value={sourceId} onChange={e=>void loadOptions(e.target.value)}>{sources.map(s=><option key={s.membershipId} value={s.membershipId}>{s.company} · {s.network}</option>)}</select></label>}
      {notice&&<p className="accountNotice" role="alert">{notice}</p>}
      {!!bookings.length&&<section aria-label="Deine Stadtnetzwerk-Buchungen" className="cityExpansionBookings"><h4>Deine Stadtnetzwerk-Buchungen</h4>{bookings.map(b=><article key={b.id}><strong>{b.company} · {money(b.monthlyNetCents)} netto monatlich</strong><p>{date(b.startsOn)} bis {lastDate(b.endsBefore)} · {({prepared:"SEPA-Mandat noch offen",accepted:"Gebucht und aktiviert",review:"Buchung oder Zahlung wird geprüft",expired:"Buchung abgelaufen",ended:"Laufzeit beendet",replaced:"Durch ein neues Paket ersetzt"} as Record<string,string>)[b.state]||"Status wird geprüft"}</p>{b.canResume&&<button type="button" className="accountButton" disabled={busy} onClick={()=>void mandate(b.id)}>SEPA-Mandat erteilen</button>}{b.state==="accepted"&&b.networkSlug&&<a className="accountButton secondary" href={`/portal/netzwerk/${encodeURIComponent(b.networkSlug)}/konto?sepa=eingereicht`}>Stadtnetzwerk und Rechnungen öffnen</a>}{b.credits.map(d=><p key={d.id}>{d.number} · Guthaben {money(d.grossCents)} {d.downloadable&&<button type="button" className="accountButton secondary" disabled={busy} onClick={()=>void downloadCredit(b,d.id)}>Korrekturbeleg als PDF</button>}</p>)}</article>)}<button type="button" className="accountButton secondary" disabled={busy} onClick={()=>{setBusy(true);void loadBookings().catch(e=>setNotice(e instanceof Error?e.message:"Status nicht verfügbar.")).finally(()=>setBusy(false));}}>Buchungsstatus aktualisieren</button></section>}
      <div id={prefix+"-wizard"} hidden={!!pendingId} className="cityExpansionWizard">
      <ol className="cityExpansionSteps" aria-label="Buchungsfortschritt">{["Städte wählen","Rechnungsdaten","Prüfen & buchen"].map((label,i)=><li key={label} aria-current={step===i+1?"step":undefined} data-complete={step>i+1}><span>{step>i+1?"✓":i+1}</span>{label}</li>)}</ol>
      <h4 ref={heading} tabIndex={-1} className="cityExpansionStepTitle">{step===1?"Wo möchtest du dich vernetzen?":step===2?"Prüfe deine Rechnungsdaten":"Deine Auswahl. Dein neuer Beitrag."}</h4>
      {options&&!pendingId&&<div hidden={step!==1}>
        <fieldset disabled={busy} className="cityExpansionChoices"><legend>Stadtnetzwerke für {options.companyName}</legend>
          <label className="cityExpansionNationwide"><input type="checkbox" checked={nationwide} disabled={!available.length} onChange={e=>{setQuote(null);setNotice("");setSelected(e.target.checked?available.map(c=>c.slug):[]);}}/><span><strong>Bundesweit vernetzen</strong><small>Alle Stadtnetzwerke · insgesamt 149 € netto pro Monat</small></span></label>
          <label>Ort suchen<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Zum Beispiel Berlin oder München"/></label>
          <div className="cityExpansionCityList">{filtered.map(c=><label key={c.slug} className={c.status==="blocked"?"cityExpansionBlocked":""}>
            <input type="checkbox" checked={c.status==="booked"||c.status==="included"||selected.includes(c.slug)} disabled={c.status!=="available"} onChange={e=>choose(c.slug,e.target.checked)}/>
            <span>{c.city}{c.status!=="available"&&<small>{c.status==="booked"?"Bereits gebucht":c.status==="included"?"Bereits ohne Zusatzbeitrag enthalten":"Zugang gesperrt"}</small>}</span>
          </label>)}</div>
          {!filtered.length&&<p role="status">Keine Stadt zu dieser Suche gefunden.</p>}
        </fieldset>
        <p className="accountMuted">Bereits enthaltene Zugänge werden nicht noch einmal verkauft. Zugangssperren bleiben auch bei bundesweiter Mitgliedschaft bestehen.</p>
        <button type="button" className="accountButton" disabled={busy||!selected.length} onClick={()=>void preview()}>{busy?"Wird geprüft …":"Weiter zu den Rechnungsdaten"}</button>
      </div>}
      {busy&&!options&&<p role="status">Deine Stadtnetzwerke werden geladen …</p>}
      {quote&&<section hidden={step===1} className="cityExpansionSummary" aria-labelledby={prefix+"-quote"}>
        <aside className="cityExpansionQuote">
        <span className="cityExpansionKicker">Dein Stadtnetzwerk-Paket</span>
        <h4 id={prefix+"-quote"}>{quote.nationwide?"Dein bundesweites Stadtnetzwerk-Paket":`${quote.selectedSlugs.length} Stadtnetzwerke für dein Unternehmen`}</h4>
        <p className="cityExpansionPrice">{money(quote.monthlyNetCents)}<span>netto pro vollem Kalendermonat</span></p>
        <p>{money(quote.monthlyNetCents+Math.round(quote.monthlyNetCents*.19))} inklusive 19 % Umsatzsteuer pro vollem Monat.</p>
        <dl><div><dt>Neue gemeinsame Laufzeit</dt><dd>{date(quote.startsOn)} bis {lastDate(quote.endsBefore)} · zwölf Monate</dd></div>
          <div><dt>Gesamtbeitrag der neuen Laufzeit</dt><dd>{money(quote.calendar.grossCents)} inklusive Umsatzsteuer</dd></div>
          {quote.creditGrossCents>0&&<div><dt>Anrechnung bereits bezahlter Zeiträume</dt><dd>− {money(quote.creditGrossCents)}</dd></div>}
          <div><dt>Verbleibender Gesamtbeitrag</dt><dd>{money(quote.remainingGrossCents)} inklusive Umsatzsteuer</dd></div>
        </dl>
        {quote.refundGrossCents>0&&<p>Ein verbleibendes Guthaben von {money(quote.refundGrossCents)} muss vor der Buchung geprüft werden.</p>}
        {!!quote.blockedSlugs.length&&<p>Für {quote.blockedSlugs.length} Städte bleibt die bestehende Zugangssperre bestehen.</p>}
        <details className="cityExpansionFinePrint"><summary>So wird die Erweiterung abgerechnet</summary><p>Mit der Neubuchung beginnt für das gesamte Stadtnetzwerk-Paket eine neue Laufzeit von zwölf Monaten. Bereits bezahlte Restzeiträume werden berücksichtigt. Die monatliche Zahlung erfolgt gemeinsam per SEPA-Mandat; begonnene Kalendermonate werden anteilig berechnet.</p></details>
        <button type="button" className="cityExpansionTextButton" disabled={busy} onClick={()=>go(1)}>Stadtauswahl ändern</button>
        </aside>
        {!quote.bookingEnabled&&<p className="accountNotice" role="status">Dies ist eine unverbindliche Vorschau. Die verbindliche Buchung ist noch nicht freigeschaltet. Es wurde nichts gebucht und keine Zahlung ausgelöst.</p>}
        {quote.bookingEnabled&&!pendingId&&<form className="accountForm cityExpansionBooking" onSubmit={e=>{if(step!==3){e.preventDefault();return;}void book(e);}}>
          <div hidden={step!==2} className="cityExpansionBillingFields">
          <h4>Rechnungsempfänger</h4>
          <p>Deine vorhandenen Angaben sind vorausgefüllt. Bitte kurz prüfen und bei Bedarf ergänzen.</p>
          <div className="cityExpansionFieldGrid">
          {[['legalName','Rechtlicher Unternehmensname'],['invoiceContact','Rechnungskontakt'],['invoiceEmail','Rechnungs-E-Mail'],['invoiceStreet','Straße und Hausnummer'],['invoicePostalCode','Postleitzahl'],['invoiceCity','Ort']].map(([name,label])=><label key={name}>{label}<input name={name} type={name==='invoiceEmail'?'email':'text'} defaultValue={options?.billingDefaults?.[name]||''} required readOnly={name==='legalName'} maxLength={name==='invoicePostalCode'?20:200}/></label>)}
          <input type="hidden" name="invoiceCountry" value="DE"/><label>Umsatzsteuer-ID (optional)<input name="invoiceVatId" maxLength={50}/></label>
          </div>
          <div className="cityExpansionActions"><button type="button" className="accountButton secondary" disabled={busy} onClick={()=>go(1)}>Zurück</button><button type="button" className="accountButton" disabled={busy} onClick={e=>{const form=e.currentTarget.form;if(!form)return;const fields=form.querySelectorAll<HTMLInputElement>('.cityExpansionBillingFields input');for(const field of fields){if(!field.reportValidity())return;}const f=new FormData(form);setBillingSummary(['legalName','invoiceContact','invoiceStreet','invoicePostalCode','invoiceCity','invoiceEmail'].map(k=>String(f.get(k)||'')).filter(Boolean).join(' · '));go(3);}}>Weiter zur Bestätigung</button></div>
          </div>
          <div hidden={step!==3} className="cityExpansionConfirmation">
          <div className="cityExpansionBillingReview"><h4>Deine Rechnungsdaten</h4><p>{billingSummary}</p><button type="button" className="cityExpansionTextButton" disabled={busy} onClick={()=>go(2)}>Angaben bearbeiten</button></div>
          <h4>Verbindlich bestätigen</h4>
          <label className="accountConsent"><input type="checkbox" name="agreement" required={step===3}/><span>Ich bin für mein Unternehmen zur Buchung berechtigt und buche das gesamte oben angezeigte Stadtnetzwerk-Paket verbindlich mit neuer gemeinsamer Laufzeit von zwölf Monaten, zum angezeigten Beitrag und unter Anrechnung der ausgewiesenen Guthaben. Ich akzeptiere die <a href="/agb/stand-2026-12-09-city-expansion" target="_blank" rel="noopener noreferrer">AGB</a>.</span></label>
          <label className="accountConsent"><input type="checkbox" name="sepa" required={step===3}/><span>Ich stimme der monatlichen Zahlung per SEPA-Mandat und dem elektronischen Rechnungsversand als E-Rechnung mit PDF-Darstellung zu. Begonnene Monate werden anteilig berechnet. Einstieg und erster voller Monat werden gemeinsam eingezogen; anschließend erfolgt der Einzugsauftrag am letzten Freitag für den Folgemonat. Es gilt eine Vorankündigungsfrist von mindestens zwei Kalendertagen. Die Bank kann die tatsächliche Belastung später ausführen.</span></label>
          <p>Im nächsten Schritt erteilst du das SEPA-Mandat für die neue Buchung. Erst nach erfolgreicher Mandatszuordnung wird das Paket aktiviert. Bisherige Stadtbuchungen laufen bis dahin unverändert weiter. Bitte innerhalb von 24 Stunden abschließen; andernfalls verfällt dieser Buchungsvorgang ohne neue Freischaltung oder Einzug.</p>
          <button type="submit" className="accountButton" disabled={busy}>Jetzt kostenpflichtig buchen · {money(quote.monthlyNetCents)} netto monatlich</button>
          </div>
        </form>}
      </section>}
      </div>
    </div>
  </section>;
}
