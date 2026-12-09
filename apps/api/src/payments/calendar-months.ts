import {addCalendarDays,calendarDate} from "../networks/invoice-schedule";

export const CALENDAR_SEPA_VERSION="portal-calendar-2026-12-07-v2";
export interface CalendarSepaPeriod {
  key:string;from:string;until:string;days:number;calendarDays:number;
  monthlyNetCents:number;netCents:number;vatCents:number;grossCents:number;
  invoiceOn:string;collectOn:string;
}
export interface CalendarSepaCollection {key:string;periodKeys:string[];grossCents:number;invoiceOn:string;collectOn:string}
const ordinal=(s:string)=>Date.parse(calendarDate(s)+"T12:00:00Z")/86_400_000;
export const berlinCalendarDate=(instant:string|Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(instant));
export function addCalendarMonths(value:string,months:number){
  calendarDate(value);
  if(!Number.isSafeInteger(months)||months<0||months>120)throw Error("Ungültige Monatsanzahl");
  const [y,m,d]=value.split("-").map(Number),first=new Date(Date.UTC(y,m-1+months,1,12));
  const last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0,12)).getUTCDate();
  first.setUTCDate(Math.min(d,last));return first.toISOString().slice(0,10);
}
/** Last Friday before the billed calendar month, independent of server timezone. */
export function lastFridayBeforeMonth(month:string){
  calendarDate(month);
  const last=addCalendarDays(month.slice(0,7)+"-01",-1);
  const weekday=new Date(last+"T12:00:00Z").getUTCDay();
  return addCalendarDays(last,-((weekday-5+7)%7));
}
/** Date-only plan: Berlin calendar days, half-open service periods, invoice-level rounding. */
export function calendarSepaPlan(startOn:string,monthlyNetCents:number){
  calendarDate(startOn);
  if(!Number.isSafeInteger(monthlyNetCents)||monthlyNetCents<=0||monthlyNetCents>100_000_000)throw Error("Ungültiger Monatsbeitrag");
  const endsBefore=addCalendarMonths(startOn,12),periods:CalendarSepaPeriod[]=[];
  for(let month=startOn.slice(0,7)+"-01";month<endsBefore;month=addCalendarMonths(month,1)){
    const next=addCalendarMonths(month,1),from=month<startOn?startOn:month,until=next<endsBefore?next:endsBefore;
    if(from>=until)continue;
    const days=ordinal(until)-ordinal(from),calendarDays=ordinal(next)-ordinal(month);
    const netCents=Math.floor((2*monthlyNetCents*days+calendarDays)/(2*calendarDays));
    const vatCents=Math.floor((netCents*19+50)/100);
    const scheduled=periods.length?lastFridayBeforeMonth(month):addCalendarDays(startOn,2);
    const plannedInvoice=addCalendarDays(scheduled,-7);
    const invoiceOn=plannedInvoice<startOn?startOn:plannedInvoice;
    const earliest=addCalendarDays(invoiceOn,2),collectOn=scheduled<earliest?earliest:scheduled;
    periods.push({key:month.slice(0,7),from,until,days,calendarDays,monthlyNetCents,netCents,vatCents,grossCents:netCents+vatCents,invoiceOn,collectOn});
  }
  const initialPartial=periods[0].days<periods[0].calendarDays;
  const requiresCombinedCollection=initialPartial||periods.some(p=>p.grossCents<50);
  const collections:CalendarSepaCollection[]=periods.map(p=>({key:p.key,periodKeys:[p.key],grossCents:p.grossCents,invoiceOn:p.invoiceOn,collectOn:p.collectOn}));
  // Collect the entry stub and first full month together immediately after mandate notice.
  if(initialPartial&&collections.length>1){
    const first=collections[0],next=collections[1];
    first.periodKeys.push(...next.periodKeys);first.grossCents+=next.grossCents;
    collections.splice(1,1);
  }
  for(let i=0;i<collections.length;){
    const c=collections[i];if(c.grossCents>=50){i++;continue;}
    if(collections.length===1)throw Error("Gesamtbetrag unter dem Mindesteinzug");
    const target=collections[i+1]||collections[i-1];
    target.periodKeys=[...target.periodKeys,...c.periodKeys].sort();target.grossCents+=c.grossCents;
    // Never postpone a small entry debit: collect its next period in advance.
    if(i===0){target.invoiceOn=c.invoiceOn;target.collectOn=c.collectOn;}
    collections.splice(i,1);if(i)i--;
  }
  for(const c of collections)for(const key of c.periodKeys){const p=periods.find(p=>p.key===key)!;p.collectOn=c.collectOn;if(p.invoiceOn>c.invoiceOn)p.invoiceOn=c.invoiceOn;}
  return {version:CALENDAR_SEPA_VERSION,timezone:"Europe/Berlin" as const,startsOn:startOn,endsBefore,periods,collections,
    minimumCollectionCents:50,requiresCombinedCollection,
    netCents:periods.reduce((n,p)=>n+p.netCents,0),vatCents:periods.reduce((n,p)=>n+p.vatCents,0),grossCents:periods.reduce((n,p)=>n+p.grossCents,0)};
}
