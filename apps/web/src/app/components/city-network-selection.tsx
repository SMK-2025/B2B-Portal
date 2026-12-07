"use client";
import {useState} from "react";
import {citySelectionMonthly} from "../lib/member-contribution";
import "./city-network-selection.css";
export type CityChoice={slug:string;name:string;city:string};
export const citySelectionMinimum=citySelectionMonthly;
export function CityNetworkSelection({networks,selected,primary,onChange,disabled=false}:{networks:CityChoice[];selected:string[];primary:string;onChange:(slugs:string[])=>void;disabled?:boolean}) {
 const [query,setQuery]=useState("");
 const [individualSelection,setIndividualSelection]=useState(selected.length<10?selected:[primary]);
 const nationwide=selected.length>=10;
 function chooseNationwide(checked:boolean){
  if(checked){setIndividualSelection(selected);onChange(networks.map(n=>n.slug));setQuery("");}
  else onChange(individualSelection.filter(slug=>networks.some(n=>n.slug===slug)));
 }
 function chooseCity(slug:string,checked:boolean){
  const next=checked?[...selected,slug]:selected.filter(s=>s!==slug);
  if(next.length>=10)setIndividualSelection(selected);
  onChange(next);
 }
 const money=(citySelectionMinimum(selected.length)/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
 return <fieldset className="cityNetworkSelection full" disabled={disabled}>
  <legend>Auch in weiteren Stadtnetzwerken aktiv sein?</legend>
  <p>Wählen Sie Ihre Städte. Ein Zugang, getrennte Mitgliederbereiche. Vereins- und geschlossene Netzwerke sind nicht enthalten.</p>
  <p>Ihre Unternehmensseite wird in den gebuchten Stadtnetzwerken geführt. Private Chats und Anfragen bleiben im jeweiligen Netzwerk.</p>
  <label className="cityNationwideChoice">
   <input type="checkbox" checked={nationwide} disabled={networks.length<10} onChange={e=>chooseNationwide(e.target.checked)}/>
   <span><strong>Alle Stadtnetzwerke – bundesweit</strong><small>Ein fester Gesamtbeitrag von 149 € netto monatlich für alle Stadtnetzwerke zusammen – nicht je Stadt.</small></span>
  </label>
  {nationwide?<p className="cityNationwideActive">Alle {networks.length} Stadtnetzwerke sind enthalten. Deaktivieren Sie die bundesweite Auswahl, um wieder einzelne Städte zu wählen.</p>:<>
  <label>Ort suchen<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Zum Beispiel Berlin oder München" /></label>
  <div className="cityNetworkSelectionList">
   {networks.filter(n=>n.city.toLocaleLowerCase("de").includes(query.toLocaleLowerCase("de"))).map(n=><label key={n.slug}>
    <input type="checkbox" checked={selected.includes(n.slug)} disabled={n.slug===primary} onChange={e=>chooseCity(n.slug,e.target.checked)}/>
    <span>{n.city}{n.slug===primary && <small>Ihr gewähltes Stadtnetzwerk</small>}</span>
   </label>)}
  </div>
  </>}
  <p role="status"><strong>{selected.length>=10?"Bundesweiter Zugang zu allen Stadtnetzwerken":`${selected.length} Stadtnetzwerk${selected.length===1?"":"e"}`} · {money} netto pro Monat</strong></p>
  <p>Ein bis neun Netzwerke: 9,90 € je Stadt und Monat. Ab dem zehnten Netzwerk: insgesamt 149 € netto pro Monat für alle Stadtnetzwerke.</p>
 </fieldset>;
}
