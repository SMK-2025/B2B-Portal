"use client";
import "./member-contribution-field.css";
export function MemberContributionField({minimum=990}:{minimum?:number}) {
 const money=(minimum/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
 return <section className="memberContributionBox full" aria-label="Fester Monatsbeitrag">
  <h3>Ihr fester Monatsbeitrag</h3>
  <p><strong>{money} netto pro Monat</strong> für Ihre Stadtauswahl.</p>
  <p>Ein bis neun Stadtnetzwerke: 9,90 € je Netzwerk und Monat. Ab dem zehnten Netzwerk: insgesamt 149 € netto monatlich für alle Stadtnetzwerke. Vereins- und geschlossene Netzwerke sind nicht enthalten.</p>
  <p className="contributionHelp">Zwölf Monate Laufzeit. Abrechnung im Voraus, zuzüglich 19 % Umsatzsteuer. Keine freiwilligen Mehrzahlungen.</p>
 </section>;
}
