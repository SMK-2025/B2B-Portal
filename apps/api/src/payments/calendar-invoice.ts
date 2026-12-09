import type {NetworkOrderRecord} from "../core/domain";
import type {InvoiceData} from "../networks/invoice-document";
import {berlinMidnight,calendarDate} from "../networks/invoice-schedule";
import {CALENDAR_SEPA_VERSION,berlinCalendarDate,type CalendarSepaPeriod} from "./calendar-months";

/** A period invoice is a copy. The booked contract and all older annual invoices stay immutable. */
export function calendarInvoiceData(order:NetworkOrderRecord,periodKey:string,number:string,issuedOn:string,payment:NonNullable<InvoiceData["directDebit"]>):InvoiceData {
  const plan=order.sepa?.calendarPlan;
  if(order.paymentPlan!=="sepa_monthly" || !plan || plan.version!==CALENDAR_SEPA_VERSION || plan.startsOn!==berlinCalendarDate(order.serviceStartsAt!) || plan.endsBefore!==berlinCalendarDate(order.serviceEndsAt!))throw Error("Keine passende Kalenderbuchung");
  const period=plan.periods.find(p=>p.key===periodKey);
  if(!period || !number || number.length>60)throw Error("Ungültiger Rechnungszeitraum");
  calendarDate(issuedOn);calendarDate(payment.collectOn);
  if(issuedOn<period.invoiceOn)throw Error("Rechnung ist noch nicht fällig");
  const copy=structuredClone(order);
  copy.annualNetCents=period.netCents;copy.vatCents=period.vatCents;copy.grossCents=period.grossCents;
  copy.serviceStartsAt=berlinMidnight(period.from);copy.serviceEndsAt=berlinMidnight(period.until);
  const prepaidCents=order.cityExpansion?.allocations.find(a=>a.periodKey===periodKey)?.grossCents||0;
  if(prepaidCents<0||prepaidCents>period.grossCents)throw Error("Unmatched prepaid allocation");
  return {number,issuedOn,dueOn:payment.collectOn,order:copy,calendar:structuredClone(period) as CalendarSepaPeriod,directDebit:{...payment},...(prepaidCents?{prepaidCents}:{})};
}
