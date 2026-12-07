"use client";
import {useId} from "react";
import {contributionBreakdown} from "../lib/member-contribution";
import "./member-contribution-field.css";
export function MemberContributionField({value,onChange,minimum=990,networkCount=Math.max(1,Math.floor(minimum/990))}:{value:string;onChange:(value:string)=>void;minimum?:number;networkCount?:number}) {
  const id=useId(),breakdown=contributionBreakdown(value,minimum),valid=breakdown!==null;
  const formatMoney=(cents:number)=>(cents/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
  const money=(minimum/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
  return <section className="memberContributionBox full" aria-labelledby={id+"-title"}>
    <h3 id={id+"-title"}>{networkCount>=10?"Was ist Ihnen bundesweites Netzwerken wert?":"Was ist Ihnen Ihr Unternehmernetzwerk wert?"}</h3>
    <p>Sie bestimmen Ihren Monatsbeitrag selbst – ab {money} netto. Alle Mitglieder erhalten dieselben Funktionen.</p>
    <label htmlFor={id}>{networkCount>=10?"Ihr Gesamtbeitrag für alle Stadtnetzwerke (netto/Monat)":networkCount>1?"Ihr monatlicher Gesamtbeitrag in Euro (netto)":"Ihr monatlicher Beitrag in Euro (netto)"}<input id={id} type="text" inputMode="decimal" value={value} onChange={event=>onChange(event.target.value)} required maxLength={10} autoComplete="off" aria-invalid={!valid} aria-describedby={id+"-help"}/></label>
    {networkCount>=10&&<p>Ein Gesamtbetrag für alle Stadtnetzwerke – nicht pro Stadt. Sie können bei 99 € bleiben oder freiwillig mehr beitragen.</p>}
    {breakdown&&<dl className="contributionBreakdown">
      <div><dt>Mindestbeitrag für Ihre Stadtauswahl</dt><dd>{formatMoney(breakdown.minimumMonthlyNetCents)}</dd></div>
      <div><dt>Freiwilliger Mehrbeitrag</dt><dd>{formatMoney(breakdown.voluntaryMonthlyNetCents)}</dd></div>
      <div><dt>Ihr Gesamtbeitrag netto pro Monat</dt><dd>{formatMoney(breakdown.totalMonthlyNetCents)}</dd></div>
    </dl>}
    <p id={id+"-help"} className={valid?"contributionHelp":"contributionError"}>{valid?"Ihr gewählter Monatsbeitrag gilt für zwölf Monate. Abrechnung als Jahresbetrag im Voraus, zuzüglich 19 % Umsatzsteuer.":`Bitte mindestens ${money} eingeben. Höchstens zwei Nachkommastellen; Komma oder Punkt sind möglich.`}</p>
    <p>Freiwillige Mehrbeiträge schaffen zusätzliches Budget für B2B-Kampagnen und die Mitgliedergewinnung {networkCount>1?"in Ihren gebuchten Stadtnetzwerken":"genau dieses Stadtnetzwerks"}. Netzwerke mit mehr zusätzlichem Budget können bei der Bewerbung stärker berücksichtigt werden. Der Funktionsumfang bleibt für alle gleich. Neue Mitglieder, Kontakte oder Aufträge können wir nicht garantieren.</p>
  </section>;
}
