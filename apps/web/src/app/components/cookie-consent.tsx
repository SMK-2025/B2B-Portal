"use client";
import { useEffect, useRef, useState } from "react";
import {usePathname} from "next/navigation";
import {CONSENT_KEY,CONSENT_VERSION,parseConsent} from "../lib/analytics-consent";
import {CAMPAIGN_CONSENT} from '../lib/campaign-attribution';
import {USAGE_VERSION} from '../lib/usage-contract';
import {LINKEDIN_CONSENT} from '../lib/linkedin-attribution';
type Choice = {
  necessary: true;
  statistics: boolean;
  marketing: boolean;
  campaigns: boolean;
  linkedIn:boolean;
  linkedInVersion:string;
  usage:boolean;
  usageVersion:string;
  campaignVersion: string;
  date: string;
  version: string;
};
const KEY = CONSENT_KEY;
export function CookieConsent() {
  const pathname=usePathname();
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(false);
  const [statistics, setStatistics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [campaigns,setCampaigns]=useState(false);
  const [usage,setUsage]=useState(false);
  const [linkedIn,setLinkedIn]=useState(false);
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous=document.activeElement as HTMLElement|null;
    const focusable=()=>Array.from(dialog.current?.querySelectorAll<HTMLElement>('button,a[href],input:not([disabled])')||[]);
    focusable()[0]?.focus();
    const trap=(event:KeyboardEvent)=>{
      if(event.key!=="Tab")return;
      const items=focusable(),first=items[0],last=items[items.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    };
    document.addEventListener("keydown",trap);
    return ()=>{document.removeEventListener("keydown",trap);previous?.focus();};
  },[open]);
  useEffect(() => {
    let saved=null;try{saved=parseConsent(localStorage.getItem(KEY));}catch{}
    setStatistics(saved?.statistics||false);
    setMarketing(saved?.marketing||false);
    const legal=/^\/(cookies|impressum|agb|datenschutz|barrierefreiheit)/.test(pathname);
    let extra:any=null;try{extra=JSON.parse(localStorage.getItem(KEY)||'null');}catch{}
    setCampaigns(extra?.campaignVersion===CAMPAIGN_CONSENT&&extra?.campaigns===true);
    setUsage(extra?.usageVersion===USAGE_VERSION&&extra?.usage===true);
    setLinkedIn(Boolean(saved&&extra?.linkedInVersion===LINKEDIN_CONSENT&&extra?.linkedIn===true));
    setOpen((!saved||extra?.campaignVersion!==CAMPAIGN_CONSENT||extra?.usageVersion!==USAGE_VERSION||extra?.linkedInVersion!==LINKEDIN_CONSENT)&&!legal);
    const handler = () => {let value=null;let extra:any=null;try{value=parseConsent(localStorage.getItem(KEY));extra=JSON.parse(localStorage.getItem(KEY)||'null');}catch{}setStatistics(value?.statistics||false);setMarketing(value?.marketing||false);setCampaigns(extra?.campaignVersion===CAMPAIGN_CONSENT&&extra?.campaigns===true);setUsage(extra?.usageVersion===USAGE_VERSION&&extra?.usage===true);setLinkedIn(Boolean(value&&extra?.linkedInVersion===LINKEDIN_CONSENT&&extra?.linkedIn===true));setOpen(true);};
    window.addEventListener("open-cookie-settings", handler);
    return () => window.removeEventListener("open-cookie-settings", handler);
  }, [pathname]);
  function save(stats: boolean, ads: boolean, attribution:boolean,internalUsage:boolean,linkedInMeasurement:boolean) {
    const choice: Choice = {
      necessary: true,
      statistics: stats,
      marketing: ads,
      campaigns: attribution,
      linkedIn:linkedInMeasurement,
      linkedInVersion:LINKEDIN_CONSENT,
      usage:internalUsage,
      usageVersion:USAGE_VERSION,
      campaignVersion: CAMPAIGN_CONSENT,
      date: new Date().toISOString(),
      version: CONSENT_VERSION,
    };
    try {localStorage.setItem(KEY, JSON.stringify(choice));}catch{setOpen(false);return;}
    setOpen(false);
    window.dispatchEvent(
      new CustomEvent("consent-updated", { detail: choice }),
    );
  }
  if (!open) return null;
  return (
    <div className="consentBackdrop">
      <section
        ref={dialog}
        className="consentDialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-title"
      >
        <span className="consentIcon" aria-hidden="true">
          <img src="/icons/unternehmer-netzwerke-symbol.svg" width="36" height="36" alt="" style={{background:"#fff",borderRadius:8,padding:4}} />
        </span>
        <div>
          <h2 id="consent-title">Ihre Cookie-Auswahl</h2>
          <p>
            Notwendige Technik hält das Portal sicher und nutzbar. Mit Ihrer Zustimmung
            messen wir zusätzlich die Nutzung der öffentlichen Website mit Google Analytics
            und erfassen intern die Nutzung von Website und Portalfunktionen sowie Registrierungsschritte.
            Kampagnen und persönliche Netzwerk-Mailings werten wir getrennt aus. Optional ordnen wir LinkedIn-Werbeklicks einer ersten bestätigten Mitgliedszahlung zu und melden den Abschluss an LinkedIn. Google und LinkedIn können Daten in den USA verarbeiten.
            Alle optionalen Zwecke sind freiwillig und jederzeit änderbar.
          </p>
        </div>
        {details && (
          <div className="consentOptions">
            <p>Die Website-Statistik wird über Google Tag Manager eingebunden und nicht im geschützten Mitgliederbereich eingesetzt. Für optionale Mailingauswertungen werden Linkaufrufe und daraus entstandene Registrierungen zugeordnet; diese Zuordnungen gehen nicht an Google Analytics. Weitere Informationen zu Empfängern und Speicherdauer stehen in den verlinkten Datenschutzhinweisen.</p>
            <label>
              <span>
                <strong>Notwendig</strong>
                <small>
                  Immer aktiv · Sicherheit, Sitzung, Consent und Web-App
                </small>
              </span>
              <input type="checkbox" checked disabled />
            </label>
            <label>
              <span>
                <strong>Statistik</strong>
                <small>
                  Google Analytics 4 über Google Tag Manager · pseudonyme Reichweitenanalyse · nur nach Zustimmung
                </small>
              </span>
              <input
                type="checkbox"
                checked={statistics}
                onChange={(e) => setStatistics(e.target.checked)}
              />
            </label>
            <label><span><strong>Persönliche Mailingauswertung</strong><small>Zuordnung persönlicher Netzwerk-Mailings, Linkaufrufe und Registrierungen; zusätzlich gelten die <a href="/datenschutz/mailings">Mailing-Datenschutzhinweise</a>. Keine Weitergabe dieser Zuordnung an Google Analytics.</small></span><input type="checkbox" checked={marketing} onChange={event=>setMarketing(event.target.checked)}/></label>
            <label><span><strong>Kampagnen-Erfolgsmessung</strong><small>Ordnet einen Kampagnenbesuch 30 Tage lang Ihrer neuen Registrierung, Buchung und deren Zahlungsstatus zu. Nur intern im Portal; keine Übertragung dieser Zuordnung oder Zahlungsdaten an Google oder LinkedIn. <a href="/datenschutz/kampagnen">Details zur Kampagnenmessung</a>.</small></span><input type="checkbox" checked={campaigns} onChange={event=>setCampaigns(event.target.checked)}/></label>
            <label><span><strong>Interne Nutzungsanalyse</strong><small>Misst Herkunft, Seitenaufrufe, feste Klickaktionen, Registrierungsschritte und die Nutzung von Portalfunktionen. Eine neue Registrierung kann intern mit Buchungs- und Zahlungsstatus zugeordnet werden. Keine Nachrichteninhalte, Formulareingaben oder Weitergabe dieser Analyse an Google oder LinkedIn. Aufbewahrung 30 Tage. <a href="/datenschutz/nutzungsanalyse">Details und Widerruf</a>.</small></span><input type="checkbox" checked={usage} onChange={event=>setUsage(event.target.checked)}/></label>
            <label><span><strong>LinkedIn-Anzeigenerfolg</strong><small>Speichert die LinkedIn-Klickkennung für bis zu 30 Tage und meldet eine erste bestätigte Mitgliedszahlung an LinkedIn: Klickkennung, Zeitpunkt und zufällige Ereigniskennung. Keine Namen, E-Mail-Adressen, Zahlungsbeträge, Bankdaten oder privaten Inhalte. Unabhängig von interner Analyse und Google. <a href="/datenschutz/linkedin">Datenumfang, Empfänger und Widerruf</a>.</small></span><input type="checkbox" checked={linkedIn} onChange={event=>setLinkedIn(event.target.checked)}/></label>
          </div>
        )}
        <div className="consentActions">
          <button
            className="consentSecondary"
            onClick={() => setDetails(!details)}
          >
            {details ? "Details schließen" : "Einstellungen & Details"}
          </button>
          <button
            className="consentPrimary"
            onClick={() => save(false, false,false,false,false)}
          >
            Alle ablehnen
          </button>
          <button
            className="consentPrimary"
            onClick={() =>
              save(details ? statistics : true, details ? marketing : true,details?campaigns:true,details?usage:true,details?linkedIn:true)
            }
          >
            {details ? "Auswahl speichern" : "Alle akzeptieren"}
          </button>
        </div>
        <p className="consentLinks">
          <a href="/cookies">Cookie-Richtlinie</a> ·{" "}
          <a href="/datenschutz/unternehmen">Datenschutz</a> · <a href="/impressum">Impressum</a>
        </p>
      </section>
    </div>
  );
}
export function CookieSettingsButton() {
  return (
    <button
      className="cookieSettings"
      onClick={() => window.dispatchEvent(new Event("open-cookie-settings"))}
    >
      Cookie-Einstellungen
    </button>
  );
}
