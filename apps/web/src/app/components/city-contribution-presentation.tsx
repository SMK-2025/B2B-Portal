"use client";
import {useId} from "react";
import Link from "next/link";
import {trackMembershipStart} from "./marketing-analytics";
import "./city-contribution-presentation.css";
export function CityContributionPresentation({networkName,networkSlug,prefix="",preview=false}:{networkName?:string;networkSlug?:string;prefix?:string;preview?:boolean}) {
 const id=useId();
 const href=networkSlug?`/registrieren?network=${encodeURIComponent(networkSlug)}${preview?"&contributionPreview=1":""}`:`${prefix}/netzwerke`;
 return <section className="cm-section cm-contribution" id={networkSlug?"mitgliedschaft":undefined} aria-labelledby={id}>
  <div>
   <p className="cm-eyebrow">Ihre Mitgliedschaft in {networkName||"Ihrem Stadtnetzwerk"}</p>
   <h2 id={id}>9,90 € je Stadt.<br/><em>Einfach vernetzen.</em></h2>
   <p><strong>9,90 € netto pro Stadtnetzwerk und Monat</strong> bei zwölf Monaten Laufzeit. Wählen Sie bei der Registrierung die Städte, in denen Sie aktiv sein möchten.</p>
   <p>Ein bis neun Städte werden einzeln berechnet. <strong>Ab dem zehnten Stadtnetzwerk kostet der bundesweite Zugang insgesamt 149 € netto pro Monat.</strong> Damit sind alle Stadtnetzwerke enthalten. Vereins- und geschlossene Netzwerke sind ausgeschlossen.</p>
   <p>Alle Mitglieder erhalten die im jeweiligen Netzwerk aktivierten Funktionen. Es gibt keine freiwilligen Mehrzahlungen. Kontakte und Aufträge können wir nicht garantieren.</p>
  </div>
  <aside className="cm-contribution-calculator" aria-label="Preis für ein Stadtnetzwerk">
   <p className="cm-eyebrow">Ein Stadtnetzwerk</p>
   <h3>9,90 € netto pro Monat</h3>
   <dl><div><dt>12 Monate netto</dt><dd>118,80 €</dd></div><div><dt>19 % Umsatzsteuer</dt><dd>22,57 €</dd></div><div className="cm-contribution-total"><dt>Gesamtbetrag</dt><dd>141,37 €</dd></div></dl>
   <p>Preisbeispiel bei Jahresrechnung im Voraus. Ihre genaue Stadtauswahl, die verfügbaren Zahlungsarten und den verbindlichen Gesamtpreis sehen Sie vor der Buchung.</p>
   {preview&&<p className="cm-contribution-preview">Designvorschau – keine Buchung.</p>}
   <Link className="cm-button" href={href as never} onClick={()=>{if(networkSlug)trackMembershipStart(networkSlug);}}>{networkSlug?"Jetzt Mitglied werden":"Stadtnetzwerk auswählen"}</Link>
  </aside>
 </section>;
}
