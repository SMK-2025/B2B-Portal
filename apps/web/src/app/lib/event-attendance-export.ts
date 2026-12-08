export type AttendanceListRow={memberName:string;organizationName:string;response:"registered"|"declined"|"pending";attendance:"present"|"absent"|"pending";companionCount:number;guestNames:string[]};
export type AttendanceFilters={search:string;response:"all"|AttendanceListRow["response"];attendance:"all"|AttendanceListRow["attendance"]};
export const attendanceResponseLabels={registered:"Zugesagt",declined:"Abgesagt",pending:"Keine Rückmeldung"};
export const attendanceStatusLabels={present:"Anwesend",absent:"Abwesend",pending:"Noch nicht geprüft"};
export function filterAttendance<T extends AttendanceListRow>(rows:T[],filter:AttendanceFilters):T[]{
 const search=filter.search.trim().toLocaleLowerCase("de");
 return rows.filter(r=>(!search||(r.memberName+" "+r.organizationName).toLocaleLowerCase("de").includes(search))&&
  (filter.response==="all"||r.response===filter.response)&&(filter.attendance==="all"||r.attendance===filter.attendance));
}
export function attendanceFilterLabel(f:AttendanceFilters){return `Rückmeldung: ${f.response==="all"?"Alle":attendanceResponseLabels[f.response]} · Anwesenheit: ${f.attendance==="all"?"Alle":attendanceStatusLabels[f.attendance]}${f.search.trim()?" · Suche: "+f.search.trim():""}`;}
export function attendanceTotals(rows:AttendanceListRow[]){const companions=rows.reduce((n,r)=>n+r.companionCount,0),guests=rows.reduce((n,r)=>n+r.guestNames.length,0);return {members:rows.length,companions,guests,persons:rows.length+companions+guests};}
const escape=(s:unknown)=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export function attendanceExportHtml(input:{title:string;filterLabel:string;rows:AttendanceListRow[];kind:"excel"|"pdf";startsAt?:string|null;location?:string}){
 const t=attendanceTotals(input.rows),columns=["Mitglied","Unternehmen","Rückmeldung","Anwesenheit","Begleitpersonen","Gäste","Personen gesamt"];
 const cell=(s:string)=>escape(input.kind==="excel"&&/^[\s]*[=+@-]/.test(s)?"'"+s:s);
 const rows=input.rows.map(r=>[r.memberName,r.organizationName,attendanceResponseLabels[r.response],attendanceStatusLabels[r.attendance],String(r.companionCount),r.guestNames.join(", "),String(1+r.companionCount+r.guestNames.length)]);
 return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Teilnehmerliste · ${escape(input.title)}</title><style>body{font:12px Arial,sans-serif;color:#142637;margin:24px}h1{font-size:22px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccd3dc;padding:8px;text-align:left;vertical-align:top}th{background:#f1f3f6}thead{display:table-header-group}tr{break-inside:avoid}small{color:#526477}@page{size:A4 landscape;margin:12mm}</style></head><body><h1>${escape(input.title)} – Teilnehmerliste</h1>${input.startsAt?`<p>Termin: ${escape(new Date(input.startsAt).toLocaleString("de-DE",{timeZone:"Europe/Berlin"}))}</p>`:""}${input.location?`<p>Ort: ${escape(input.location)}</p>`:""}<p>${escape(input.filterLabel)}</p><p><strong>${t.members} Mitglieder · ${t.companions} Begleitpersonen · ${t.guests} genannte Gäste · ${t.persons} Personen in dieser Auswahl</strong></p><p><small>Personenzahlen gemäß Listenangaben; eine Zusage ist keine Anwesenheitsbestätigung. Nur die gefilterten Einträge sind enthalten.</small></p><table><thead><tr>${columns.map(c=>`<th>${escape(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${cell(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`;
}
