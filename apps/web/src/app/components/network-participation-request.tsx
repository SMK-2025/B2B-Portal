"use client";
import {useEffect,useRef,useState,type FormEvent,type ChangeEvent} from "react";
import Link from "next/link";
import {cityNetwork} from "../lib/city-networks";
import {portalRequest} from "../lib/portal-api";
import {authorizedMailingToken} from "../lib/mailing-token";
import {authorizedCampaignToken} from '../lib/campaign-attribution';
import {authorizedLinkedInToken} from '../lib/linkedin-attribution';
import {authorizedUsageToken} from '../lib/usage-tracking';
import {CityNetworkSelection,type CityChoice} from "./city-network-selection";
import {LaunchPromotionNotice,type LaunchPromotion} from "./launch-promotion-notice";
import {RegistrationSteps} from "./registration-steps";
import "./network-participation-request.css";
type Offer={monthlySepa?:{available:boolean};cityNetworks?:CityChoice[];contribution?:{minimumMonthlyNetCents:number};version:string;monthlyNetCents:number;annualNetCents:number;vatCents:number;grossCents:number;months:number;centrallyFunded:boolean;launchPromotion?:LaunchPromotion|null};
const money=(cents:number)=>(cents/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
export function NetworkParticipationRequest({network}:{network:string}){
 const city=cityNetwork(network)?.city||"";
 const [step,setStep]=useState(1),[busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState(""),[invite,setInvite]=useState("");
 const [offer,setOffer]=useState<Offer|null>(null),[loading,setLoading]=useState(false);
 const [selectedCities,setSelectedCities]=useState([network]);
 const [fields,setFields]=useState({firstName:"",lastName:"",company:"",affiliation:"",email:"",password:""});
 const [accurate,setAccurate]=useState(false);
 const [consents,setConsents]=useState({costsAccepted:false,termsAccepted:false,privacyAcknowledged:false});
 const sequence=useRef(0),heading=useRef<HTMLHeadingElement>(null);
 async function loadOffer(cities:string[]){
  const id=++sequence.current;setLoading(true);setError("");setConsents({costsAccepted:false,termsAccepted:false,privacyAcknowledged:false});
  try{const quote=await portalRequest<Offer>("/networks/participation/quote",{body:{network,cityNetworkSlugs:cities}});if(id===sequence.current)setOffer(quote);}
  catch(e){if(id===sequence.current){setOffer(null);setError(e instanceof Error?e.message:"Konditionen konnten nicht geladen werden.");}}
  finally{if(id===sequence.current)setLoading(false);}
 }
 useEffect(()=>{void loadOffer([network]);},[network]);
 function changeStep(next:number){setError("");setStep(next);requestAnimationFrame(()=>{heading.current?.focus();heading.current?.scrollIntoView({block:"start",behavior:"auto"});});}
 function field(name:keyof typeof fields){return {name,value:fields[name],onChange:(e:ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>setFields(old=>({...old,[name]:e.target.value}))};}
 function chooseCities(cities:string[]){setSelectedCities(cities);void loadOffer(cities);}
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();setError("");
  if(step===1){changeStep(2);return;}
  if(loading||!offer||!consents.costsAccepted||!consents.termsAccepted||!consents.privacyAcknowledged)return;
  setBusy(true);
  try{
   const result=await portalRequest<{invite?:string}>("/networks/participation/request",{body:{...fields,accurate,...consents,network,cityNetworkSlugs:selectedCities,offerVersion:offer.version,...(offer.contribution?{selectedMonthlyNetCents:offer.monthlyNetCents}:{}),referral:new URLSearchParams(window.location.search).get("ref"),mailingToken:authorizedMailingToken(),campaignToken:authorizedCampaignToken(),linkedInToken:authorizedLinkedInToken(),usageToken:authorizedUsageToken()}});
   setInvite(result.invite||"");setFields(old=>({...old,password:""}));setSent(true);
  }catch(e){setError(e instanceof Error?e.message:"Die Registrierung konnte nicht angelegt werden.");}
  finally{setBusy(false);}
 }
 if(sent)return <><RegistrationSteps step={2}/><section className="wizardEmailCheck" role="status"><h1>E-Mail bestätigen</h1><p>Ihre Angaben und Ihre Stadtauswahl sind gespeichert. Bestätigen Sie Ihre E-Mail-Adresse über den zugesandten Link, falls sie noch nicht bestätigt ist.</p><p>Danach geht es mit Schritt 3 weiter: Rechnungsdaten ergänzen und verbindlich buchen. Bis dahin entstehen keine Kosten und es werden keine weiteren Netzwerke freigeschaltet.</p><Link className="primary linkButton" href={`/anmelden?network=${encodeURIComponent(network)}&invite=${encodeURIComponent(invite)}` as never}>Anmelden und mit Schritt 3 fortfahren</Link></section></>;
 return <><RegistrationSteps step={step}/><h1 ref={heading} tabIndex={-1}>{step===1?"Ihr Unternehmen und Zugang":"Ihre Stadtnetzwerke"}</h1>
 <form className="formGrid participationWizard" onSubmit={submit}>
 {step===1&&<>
  <label>Vorname<input {...field("firstName")} required minLength={2} maxLength={100} autoComplete="given-name"/></label>
  <label>Nachname<input {...field("lastName")} required minLength={2} maxLength={100} autoComplete="family-name"/></label>
  <label className="full">Unternehmen<input {...field("company")} required minLength={2} maxLength={200} autoComplete="organization"/></label>
  <label className="full">Ihr Bezug zu {city}<select {...field("affiliation")} required><option value="" disabled>Bitte auswählen</option><option>Unternehmenssitz in {city}</option><option>Standort oder geschäftlich in {city} aktiv</option></select></label>
  <label className="full">Geschäftliche E-Mail-Adresse<input {...field("email")} type="email" required autoComplete="email" maxLength={254}/></label>
  <label className="full">Passwort<input {...field("password")} type="password" required minLength={12} maxLength={200} autoComplete="new-password" aria-describedby="registration-password-help"/></label>
  <p id="registration-password-help" className="full wizardNotice">Mindestens zwölf Zeichen mit Groß- und Kleinbuchstaben, Zahl und Sonderzeichen. Haben Sie bereits ein Konto, verwenden Sie Ihr bestehendes Passwort.</p>
  <label className="full legalConsent"><input type="checkbox" required checked={accurate} onChange={e=>setAccurate(e.target.checked)}/><span>Ich bestätige, dass meine Unternehmensangaben korrekt sind.</span></label>
 </>}
 {step===2&&<>
  {offer?.cityNetworks&&<CityNetworkSelection networks={offer.cityNetworks} selected={selectedCities} primary={network} onChange={chooseCities} disabled={busy||loading}/>}
  {loading&&<p className="full" role="status">Aktuelle Konditionen werden geladen …</p>}
  {!offer&&!loading&&<button type="button" className="full portalSecondary" onClick={()=>void loadOffer(selectedCities)}>Konditionen erneut laden</button>}
  {offer&&<><section className="full registrationCompactPrice" aria-label="Preisübersicht">
   <LaunchPromotionNotice promotion={offer.launchPromotion} monthlyNetCents={offer.monthlyNetCents}/>
   {offer.centrallyFunded?<p>Das Netzwerk übernimmt die Kosten.</p>:offer.launchPromotion?.available?<p>Für die kostenlose Startmitgliedschaft entstehen keine Mitgliedsgebühren. Die Konditionen bestätigen Sie abschließend in Schritt 3.</p>:<dl><div><dt>Monatlich netto</dt><dd>{money(offer.monthlyNetCents)}</dd></div><div><dt>{offer.months||12} Monate netto</dt><dd>{money(offer.annualNetCents)}</dd></div><div><dt>19 % Umsatzsteuer</dt><dd>{money(offer.vatCents)}</dd></div><div><dt>Gesamtbetrag im Voraus</dt><dd>{money(offer.grossCents)}</dd></div></dl>}
  </section>
  {offer.monthlySepa?.available&&!offer.launchPromotion?.available&&<p className="full wizardNotice">In Schritt 3 können Sie Ihre Mitgliedsbeiträge bequem monatlich per SEPA-Lastschriftmandat zahlen. Der erste und letzte Kalendermonat werden anteilig berechnet. Mitgliedsbeiträge, Einzugsplan und Gesamtbetrag bestätigen Sie vor der Buchung.</p>}
  <p className="full wizardNotice">Noch keine kostenpflichtige Buchung. Diese bestätigen Sie erst in Schritt 3 nach der E-Mail-Bestätigung.</p>
  <label className="full legalConsent"><input type="checkbox" required checked={consents.costsAccepted} onChange={e=>setConsents(old=>({...old,costsAccepted:e.target.checked}))}/><span>Ich habe Stadtauswahl, Laufzeit und Preisübersicht zur Kenntnis genommen.</span></label>
  <label className="full legalConsent"><input type="checkbox" required checked={consents.termsAccepted} onChange={e=>setConsents(old=>({...old,termsAccepted:e.target.checked}))}/><span>Ich akzeptiere die <Link href="/agb" target="_blank" rel="noopener noreferrer">AGB</Link>.</span></label>
  <label className="full legalConsent"><input type="checkbox" required checked={consents.privacyAcknowledged} onChange={e=>setConsents(old=>({...old,privacyAcknowledged:e.target.checked}))}/><span>Ich habe die <Link href="/datenschutz/unternehmen" target="_blank" rel="noopener noreferrer">Datenschutzhinweise</Link> zur Kenntnis genommen.</span></label>
  </>}
 </>}
 {error&&<p className="error full" role="alert">{error}</p>}
 <div className="wizardActions">{step===2&&<button type="button" className="portalSecondary" disabled={busy} onClick={()=>changeStep(1)}>Zurück</button>}<button type="submit" className="primary" disabled={busy||(step===2&&(loading||!offer))}>{busy?"Registrierung wird angelegt …":step===1?"Weiter zur Stadtauswahl":"Zugang anlegen und E-Mail bestätigen"}</button></div>
 </form></>;
}
