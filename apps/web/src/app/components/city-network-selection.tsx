"use client";
import {useState} from "react";
import "./city-network-selection.css";
export type CityChoice={slug:string;name:string;city:string};
export const citySelectionMinimum=(count:number)=>Math.min(Math.max(1,count),10)*990;
export function CityNetworkSelection({networks,selected,primary,onChange,disabled=false}:{networks:CityChoice[];selected:string[];primary:string;onChange:(slugs:string[])=>void;disabled?:boolean}) {
 const [query,setQuery]=useState("");
 const money=(citySelectionMinimum(selected.length)/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
 return <fieldset className="cityNetworkSelection full" disabled={disabled}>
  <legend>Auch in weiteren Stadtnetzwerken aktiv sein?</legend>
  <p>Wählen Sie Ihre Städte. Ein Zugang, getrennte Mitgliederbereiche. Vereins- und geschlossene Netzwerke sind nicht enthalten.</p>
  <p>Ihre Unternehmensseite wird in den gebuchten Stadtnetzwerken geführt. Private Chats und Anfragen bleiben im jeweiligen Netzwerk.</p>
  <label>Ort suchen<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Zum Beispiel Berlin oder München" /></label>
  <div className="cityNetworkSelectionList">
   {networks.filter(n=>n.city.toLocaleLowerCase("de").includes(query.toLocaleLowerCase("de"))).map(n=><label key={n.slug}>
    <input type="checkbox" checked={selected.includes(n.slug)} disabled={n.slug===primary} onChange={e=>onChange(e.target.checked?[...selected,n.slug]:selected.filter(s=>s!==n.slug))}/>
    <span>{n.city}{n.slug===primary && <small>Ihr gewähltes Stadtnetzwerk</small>}</span>
   </label>)}
  </div>
  <p role="status"><strong>{selected.length>=10?"Bundesweiter Zugang zu allen Stadtnetzwerken":`${selected.length} Stadtnetzwerk${selected.length===1?"":"e"}`} · mindestens {money} netto pro Monat</strong></p>
  <p>Je Stadt mindestens 9,90 € netto monatlich, ab zehn Städten insgesamt mindestens 99 €. Freiwillig mehr zu zahlen unterstützt zusätzliche Reichweite und Mitgliedergewinnung. Kontakte oder Aufträge sind nicht garantiert.</p>
 </fieldset>;
}
