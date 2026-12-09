import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {calendarSepaPlan} from "../src/payments/calendar-months";
import {calendarInvoiceData} from "../src/payments/calendar-invoice";
import {expansionCreditDocument,allocateExpansionCredit} from "../src/payments/expansion-credit";
import {zugferdInvoice} from "../src/networks/zugferd-invoice";
import {berlinMidnight} from "../src/networks/invoice-schedule";
import type {NetworkOrderRecord} from "../src/core/domain";
async function main(){
 const out=resolve(process.argv[2]||"tmp/pdfs/city-expansion");await mkdir(out,{recursive:true});
 const plan=calendarSepaPlan("2026-12-09",1980),order={id:"synthetic-pdf-only",kind:"member_annual",orderedByUserId:"test-pdf-member",networkId:"test",paymentPlan:"sepa_monthly",monthlyNetCents:1980,minimumTermMonths:12,annualNetCents:plan.netCents,vatCents:plan.vatCents,grossCents:plan.grossCents,invoiceCompany:"Testunternehmen GmbH",invoiceContact:"Test Kontakt",invoiceEmail:"test@example.invalid",invoiceStreet:"Musterstraße 1",invoicePostalCode:"12345",invoiceCity:"Teststadt",invoiceCountry:"DE",serviceStartsAt:berlinMidnight(plan.startsOn),serviceEndsAt:berlinMidnight(plan.endsBefore),sepa:{calendarPlan:plan}} as NetworkOrderRecord;
 const original={number:"TEST-OLD-0001",issuedOn:"2026-12-01",dueOn:"2026-12-03",order};
 const credit=expansionCreditDocument(original,{orderId:order.id,invoiceId:"test-receipt",from:"2026-12-09",until:"2027-01-01",netCents:735,vatCents:139,grossCents:874},"TEST-UN-K-0001","2026-12-09");
 const docs:[string,typeof credit][]=[["credit-note.pdf",credit]];
 for(const [name,amount] of [["partial-prepaid.pdf",874],["fully-prepaid.pdf",plan.periods[0].grossCents]] as const){
  const o=structuredClone(order),a=allocateExpansionCredit(plan,amount);o.sepa!.calendarPlan=a.calendar;o.cityExpansion={sourceMembershipId:"test",sourceCompanyId:"test",requestKey:"test",requestHash:"test",state:"accepted",creditGrossCents:amount,allocations:a.allocations,acceptedQuoteHash:"test"};
  docs.push([name,calendarInvoiceData(o,plan.periods[0].key,"TEST-"+name,"2026-12-09",{mandateReference:"TEST-MANDATE",creditorId:"BE39ZZZCITD000000037",last4:"3000",collectOn:"2026-12-11"})]);
 }
 for(const [name,data] of docs){const bytes=await zugferdInvoice(data);await writeFile(resolve(out,name),bytes);await writeFile(resolve(out,name+".json"),JSON.stringify(data));process.stdout.write(JSON.stringify({name,validated:true,bytes:bytes.length})+"\n");}
}
main().catch(e=>{process.stderr.write(String(e.stderr||e.stdout||e.message)+"\n");process.exitCode=1;});
