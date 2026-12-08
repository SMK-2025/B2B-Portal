export type AttendanceListRow={memberName:string;organizationName:string;response:"registered"|"declined"|"pending";attendance:"present"|"absent"|"pending";companionCount:number;guestNames:string[]};
export type AttendanceFilters={search:string;response:"all"|AttendanceListRow["response"];attendance:"all"|AttendanceListRow["attendance"]};
export function filterAttendance<T extends AttendanceListRow>(rows:T[],filter:AttendanceFilters):T[]{
 const search=filter.search.trim().toLocaleLowerCase("de");
 return rows.filter(r=>(!search||(r.memberName+" "+r.organizationName).toLocaleLowerCase("de").includes(search))&&
  (filter.response==="all"||r.response===filter.response)&&(filter.attendance==="all"||r.attendance===filter.attendance));
}
export function attendanceTotals(rows:AttendanceListRow[]){const companions=rows.reduce((n,r)=>n+r.companionCount,0),guests=rows.reduce((n,r)=>n+r.guestNames.length,0);return {members:rows.length,companions,guests,persons:rows.length+companions+guests};}
