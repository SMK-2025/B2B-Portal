"use client";
import { useEffect, useState } from "react";
import { getPortalSession, portalRequest } from "../lib/portal-api";
import { calendarDateLabel, calendarLastDay } from "../lib/calendar-sepa";
type Invoice = { id: string; number: string; from: string; until: string; grossCents: number;prepaidCents?:number;dueGrossCents?:number; collectOn: string; status: string; collectionStatus: string; downloadable: boolean };
const states:Record<string,string>={pending:"Einzug vorgesehen",creating:"Einreichung wird geprüft",processing:"Einzug in Bearbeitung",paid:"Bezahlt",failed:"Einzug fehlgeschlagen",review:"Manuelle Prüfung erforderlich"};
export function CalendarInvoices({orderId,refreshKey}:{orderId:string;refreshKey:string}) {
  const [rows,setRows]=useState<Invoice[]>([]),[loading,setLoading]=useState(true),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  const path=`/payments/orders/${encodeURIComponent(orderId)}/calendar-invoices`;
  async function load(){setLoading(true);setNotice("");try{setRows(await portalRequest<Invoice[]>(path,{token:getPortalSession()||""}));}catch(e){setNotice(e instanceof Error?e.message:"Monatsrechnungen konnten nicht geladen werden.");}finally{setLoading(false);}}
  useEffect(()=>{void load();},[path,refreshKey]);
  async function download(row:Invoice){setBusy(true);setNotice("");try{
    const pdf=await portalRequest<{base64:string;number:string}>(`${path}/${encodeURIComponent(row.id)}`,{token:getPortalSession()||""});
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(pdf.base64),c=>c.charCodeAt(0))],{type:"application/pdf"}));
    const a=document.createElement("a");a.href=url;a.download=pdf.number+".pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{setNotice("Die PDF-Rechnung konnte nicht geladen werden.");}finally{setBusy(false);}}
  return <section aria-label="Eigene Monatsrechnungen"><h4>Ihre Monatsrechnungen</h4>
    {notice&&<p role="alert">{notice}</p>}{loading?<p role="status">Rechnungen werden geladen …</p>:!rows.length?<p>Nach Mandatserteilung und Erstellung erscheinen Ihre Rechnungen hier. Es wurde noch kein Zahlungseingang bestätigt.</p>:<ul>{rows.map(row=><li key={row.id}><strong>{row.number}</strong> · {calendarDateLabel(row.from)}–{calendarLastDay(row.until)} · {(row.grossCents/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"})}{!!row.prepaidCents&&<> · Guthaben {(row.prepaidCents/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"})} · Restbetrag {((row.dueGrossCents??row.grossCents-row.prepaidCents)/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"})}</>}<br/>{row.status==="review"?"Rechnungsversand wird geprüft":states[row.collectionStatus]||"Zahlungsstatus wird geprüft"} · Einzugsauftrag frühestens {calendarDateLabel(row.collectOn)} {row.downloadable&&<button type="button" className="accountButton secondary" disabled={busy} onClick={()=>void download(row)}>PDF herunterladen</button>}</li>)}</ul>}
    <button type="button" className="accountButton secondary" disabled={loading||busy} onClick={()=>void load()}>Monatsrechnungen aktualisieren</button>
  </section>;
}
