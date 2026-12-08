"use client";
import {useEffect,useState,type FormEvent} from "react";
import {getPortalSession,portalRequest} from "../lib/portal-api";
import "./event-attendance.css";
type Member={membershipId:string;memberName:string;organizationName:string;events:number;registered:number;declined:number;unanswered:number;present:number;absent:number;unchecked:number;noShows:number;pastEvents:number;lastAttendedAt:string|null};
type Report={eventCount:number;members:Member[]};
export function EventParticipationReport({networkId}:{networkId:string}){
 const [report,setReport]=useState<Report|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[search,setSearch]=useState("");
 async function load(from="",until=""){const token=getPortalSession();if(!token)return;setBusy(true);setError("");try{const q=new URLSearchParams();if(from)q.set("from",from);if(until)q.set("until",until);setReport(await portalRequest<Report>(`/networks/${networkId}/event-participation?${q}`,{token}));}catch(e){setError(e instanceof Error?e.message:"Auswertung konnte nicht geladen werden.");}finally{setBusy(false);}}
 useEffect(()=>{void load();},[networkId]);
 function filter(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);void load(String(f.get("from")||""),String(f.get("until")||""));}
 const rows=(report?.members||[]).filter(r=>(r.memberName+" "+r.organizationName).toLocaleLowerCase("de").includes(search.toLocaleLowerCase("de")));
 return <section className="networkCard"><header><div><h2>Teilnahme & Anwesenheit</h2><p>Veranstaltungsbeteiligung im eigenen Netzwerk</p></div></header>
  <div className="eventParticipationBody"><p>Zusagen sind keine Anwesenheitsbestätigung. „Nicht erschienen“ zählt nur bei vergangenen Veranstaltungen mit Zusage und ausdrücklich bestätigter Abwesenheit. Ungeprüfte Einträge bleiben offen. Abgesagte Veranstaltungen werden nicht mitgezählt.</p>
  <form className="eventParticipationFilters" onSubmit={filter}><label>Veranstaltungen ab<input type="date" name="from"/></label><label>Bis einschließlich<input type="date" name="until"/></label><button className="networkPrimary" disabled={busy}>{busy?"Lädt …":"Zeitraum anwenden"}</button></form>
  {error&&<p role="alert" className="error">{error}</p>}
  {report&&<><p>{report.eventCount} Veranstaltungen · {report.members.length} Mitglieder mit zugeordneten Veranstaltungen</p><label>Mitglied oder Unternehmen suchen <input value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="eventParticipationScroll" role="region" aria-label="Teilnahmeübersicht" tabIndex={0}><table className="eventParticipationTable"><thead><tr>{["Mitglied","Veranstaltungen","Zusagen","Absagen","Ohne Rückmeldung","Anwesend","Nicht erschienen trotz Zusage","Anwesenheit ungeprüft","Letzte Teilnahme"].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.membershipId}><th scope="row">{r.memberName}<small>{r.organizationName}</small></th><td>{r.events}</td><td>{r.registered}</td><td>{r.declined}</td><td>{r.unanswered}</td><td>{r.present}</td><td>{r.noShows}</td><td>{r.unchecked}</td><td>{r.lastAttendedAt?new Date(r.lastAttendedAt).toLocaleDateString("de-DE",{timeZone:"Europe/Berlin"}):"–"}</td></tr>)}</tbody></table></div>{!rows.length&&<p>Für diese Auswahl sind noch keine Teilnahmedaten vorhanden.</p>}</>}
 </div></section>;
}
