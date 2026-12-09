import type {NetworkOrderRecord} from "../core/domain";
import type {InvoiceData} from "../networks/invoice-document";
import {berlinMidnight} from "../networks/invoice-schedule";
import type {cityExpansionPlan} from "../networks/city-expansion-plan";
export type ExpansionQuote=ReturnType<typeof cityExpansionPlan>;
export function expansionCreditDocument(original:InvoiceData,credit:ExpansionQuote["credits"][number],number:string,issuedOn:string):InvoiceData{
  if(original.order.id!==credit.orderId||!original.number||!Number.isSafeInteger(credit.netCents)||credit.netCents<0||credit.grossCents<credit.netCents)throw Error("Unmatched credit source");
  const order=structuredClone(original.order),vat=Math.round(credit.netCents*.19),gross=credit.netCents+vat,roundingCents=credit.grossCents-gross;
  if(Math.abs(roundingCents)>1)throw Error("Credit tax rounding must be reviewed");
  order.monthlyNetCents=credit.netCents;order.minimumTermMonths=1;order.annualNetCents=credit.netCents;order.vatCents=vat;order.grossCents=gross;delete order.cityPackage;
  order.serviceStartsAt=berlinMidnight(credit.from);order.serviceEndsAt=berlinMidnight(credit.until);
  return {number,issuedOn,dueOn:issuedOn,order,creditNote:{originalNumber:original.number,originalIssuedOn:original.issuedOn,roundingCents,creditGrossCents:credit.grossCents}};
}
/** Freeze allocations at agreement time. Every credited cent is used once;
 * fully credited months still receive invoices but never payment intents. */
export function allocateExpansionCredit(plan:NonNullable<NonNullable<NetworkOrderRecord["sepa"]>["calendarPlan"]>,creditGrossCents:number){
  if(!Number.isSafeInteger(creditGrossCents)||creditGrossCents<0||creditGrossCents>plan.grossCents)throw Error("Credit exceeds booked amount");
  const calendar=structuredClone(plan);let remaining=creditGrossCents;
  const allocations=calendar.periods.map(p=>{const amount=Math.min(remaining,p.grossCents);remaining-=amount;return {periodKey:p.key,grossCents:amount};});
  for(const c of calendar.collections)c.grossCents-=allocations.filter(a=>c.periodKeys.includes(a.periodKey)).reduce((n,a)=>n+a.grossCents,0);
  for(let i=0;i<calendar.collections.length;i++){
    const c=calendar.collections[i];if(c.grossCents===0||c.grossCents>=50)continue;
    const target=calendar.collections[i+1]||calendar.collections[i-1];if(!target)throw Error("Remaining collection below minimum");
    target.periodKeys=[...target.periodKeys,...c.periodKeys].sort();target.grossCents+=c.grossCents;
    if(c.invoiceOn<target.invoiceOn){target.invoiceOn=c.invoiceOn;target.collectOn=c.collectOn;}
    calendar.collections.splice(i,1);i=-1;
  }
  for(const c of calendar.collections)for(const key of c.periodKeys){const p=calendar.periods.find(p=>p.key===key)!;p.collectOn=c.collectOn;if(p.invoiceOn>c.invoiceOn)p.invoiceOn=c.invoiceOn;}
  if(remaining||calendar.collections.reduce((n,c)=>n+c.grossCents,0)+creditGrossCents!==plan.grossCents)throw Error("Credit allocation mismatch");
  return {calendar,allocations};
}
