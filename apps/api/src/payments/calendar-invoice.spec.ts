import {describe,it,expect} from "vitest";
import {PDFDocument} from "pdf-lib";
import {calendarSepaPlan} from "./calendar-months";
import {calendarInvoiceData} from "./calendar-invoice";
import {berlinMidnight} from "../networks/invoice-schedule";
import {invoicePdf} from "../networks/invoice-document";
import {invoiceXml} from "../networks/zugferd-invoice";
import type {NetworkOrderRecord} from "../core/domain";
function sample(){
  const plan=calendarSepaPlan("2026-12-07",990);
  return {id:"synthetic-calendar",orderedByUserId:"test-user",paymentPlan:"sepa_monthly",monthlyNetCents:990,minimumTermMonths:12,annualNetCents:plan.netCents,vatCents:plan.vatCents,grossCents:plan.grossCents,invoiceCompany:"Kalender Test GmbH",invoiceContact:"Test Kontakt",invoiceStreet:"Testweg 1",invoicePostalCode:"51371",invoiceCity:"Leverkusen",invoiceCountry:"DE",serviceStartsAt:berlinMidnight(plan.startsOn),serviceEndsAt:berlinMidnight(plan.endsBefore),sepa:{calendarPlan:plan}} as NetworkOrderRecord;
}
const mandate={mandateReference:"SANDBOX-MANDATE-123",creditorId:"DE98ZZZ09999999999",last4:"3000",collectOn:"2026-12-09"};
describe("own calendar invoice and unchanged contract",()=>{
  it("creates a prorated own invoice without mutating the order",()=>{
    const order=sample(),before=structuredClone(order),data=calendarInvoiceData(order,"2026-12","UN-TEST-1","2026-12-07",mandate);
    expect(order).toEqual(before);expect(data.order.grossCents).toBe(950);expect(data.calendar?.days).toBe(25);
    const xml=invoiceXml(data);
    expect(xml).toContain("<ram:TypeCode>59</ram:TypeCode>");expect(xml).toContain("<ram:DirectDebitMandateID>SANDBOX-MANDATE-123</ram:DirectDebitMandateID>");
    expect(xml).toContain("<ram:CreditorReferenceID>DE98ZZZ09999999999</ram:CreditorReferenceID>");expect(xml).toContain("<ram:GrandTotalAmount>9.50</ram:GrandTotalAmount>");
    expect(xml).toContain("20261207");expect(xml).toContain("20261231");expect(xml).not.toContain("DE18202208000058886121");
  });
  it("renders the prepared monthly template as one page",async()=>{
    const data=calendarInvoiceData(sample(),"2026-12","UN-TEST-1","2026-12-07",mandate);
    expect((await PDFDocument.load(await invoicePdf(data))).getPageCount()).toBe(1);
  });
  it("rejects incomplete or manipulated mandate and monetary data",()=>{
    const data=calendarInvoiceData(sample(),"2026-12","UN-TEST-1","2026-12-07",mandate);
    expect(()=>invoiceXml({...data,directDebit:undefined})).toThrow();
    expect(()=>invoiceXml({...data,directDebit:{...mandate,collectOn:"2026-12-07"},dueOn:"2026-12-07"})).toThrow();
    expect(()=>invoiceXml({...data,order:{...data.order,grossCents:951}})).toThrow();
    expect(()=>invoiceXml({...data,calendar:{...data.calendar!,days:26}})).toThrow();
  });
  it("cannot silently turn a legacy annual or Stripe-invoice booking into calendar billing",()=>{
    const order=sample();delete order.sepa!.calendarPlan;
    expect(()=>calendarInvoiceData(order,"2026-12","TEST","2026-12-07",mandate)).toThrow(/Kalenderbuchung/);
  });
});
