import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { invoicePdf, type InvoiceData } from "./invoice-document";
import {addCalendarDays,calendarDate} from "./invoice-schedule";
import {addCalendarMonths} from "../payments/calendar-months";
const run = promisify(execFile);
const xml = (v: unknown) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
const amount = (n: number) => (n / 100).toFixed(2);
const date = (s: string) => s.slice(0, 10).replaceAll("-", "");
const berlinDate = (s: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(s));
export function invoiceXml(d: InvoiceData): string {
  if(d.creditNote){
    const c=d.creditNote,base=structuredClone(d);delete base.creditNote;
    if(d.calendar||d.directDebit||d.prepaidCents||!c.originalNumber||c.originalNumber.length>60||!Number.isSafeInteger(c.roundingCents)||Math.abs(c.roundingCents)>1||c.creditGrossCents!==d.order.grossCents!+c.roundingCents||c.creditGrossCents<0)throw Error("Invalid credit document");
    calendarDate(c.originalIssuedOn);
    let result=invoiceXml(base).replace('<ram:TypeCode>380</ram:TypeCode>','<ram:TypeCode>381</ram:TypeCode>');
    result=result.replace(/<ram:SpecifiedTradeSettlementPaymentMeans>[\s\S]*?<\/ram:SpecifiedTradeSettlementPaymentMeans>/,'<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>1</ram:TypeCode><ram:Information>Verrechnung mit neuem Stadtnetzwerk-Paket</ram:Information></ram:SpecifiedTradeSettlementPaymentMeans>');
    result=result.replace('14 Tage nach Rechnungsdatum ohne Abzug','Guthaben zur Verrechnung mit dem neu gebuchten Stadtnetzwerk-Paket; keine zusätzliche Zahlung.');
    if(c.roundingCents)result=result.replace('<ram:GrandTotalAmount>',`<ram:RoundingAmount>${amount(c.roundingCents)}</ram:RoundingAmount><ram:GrandTotalAmount>`);
    result=result.replace(/<ram:DuePayableAmount>[^<]+<\/ram:DuePayableAmount>/,`<ram:DuePayableAmount>${amount(c.creditGrossCents)}</ram:DuePayableAmount>`);
    return result.replace('</ram:ApplicableHeaderTradeSettlement>',`<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${xml(c.originalNumber)}</ram:IssuerAssignedID></ram:InvoiceReferencedDocument></ram:ApplicableHeaderTradeSettlement>`);
  }
  if(d.prepaidCents!==undefined&&(!d.calendar||!Number.isSafeInteger(d.prepaidCents)||d.prepaidCents<0||d.prepaidCents>d.order.grossCents!))throw Error("Invalid prepaid amount");
  const o = d.order,
    net = o.annualNetCents!,
    vat = o.vatCents!,
    gross = o.grossCents!;
  let expectedNet=o.monthlyNetCents * (o.minimumTermMonths - (d.referralMonths || 0));
  if(d.calendar){
    const p=d.calendar,month=calendarDate(p.from).slice(0,7)+"-01",next=addCalendarMonths(month,1);
    const days=(Date.parse(calendarDate(p.until)+"T12:00:00Z")-Date.parse(p.from+"T12:00:00Z"))/86_400_000;
    const monthDays=(Date.parse(next+"T12:00:00Z")-Date.parse(month+"T12:00:00Z"))/86_400_000;
    if(!d.directDebit || d.referralMonths || p.key!==month.slice(0,7) || p.until>next || days<=0 || p.days!==days || p.calendarDays!==monthDays || p.monthlyNetCents!==o.monthlyNetCents || !Number.isSafeInteger(o.monthlyNetCents) || o.monthlyNetCents<=0 || o.monthlyNetCents>100_000_000)
      throw Error("Calendar invoice period mismatch");
    expectedNet=Math.floor((2*o.monthlyNetCents*days+monthDays)/(2*monthDays));
    if(p.netCents!==expectedNet || p.vatCents!==vat || p.grossCents!==gross || berlinDate(o.serviceStartsAt!)!==p.from || berlinDate(o.serviceEndsAt!)!==p.until)
      throw Error("Calendar invoice totals mismatch");
  }
  if(d.directDebit){
    const p=d.directDebit;
    if(!d.calendar || !/^[A-Za-z0-9+?/:().,' -]{1,35}$/.test(p.mandateReference) || !/^[A-Z]{2}\d{2}[A-Z0-9]{4,31}$/.test(p.creditorId) || !/^\d{4}$/.test(p.last4) || calendarDate(p.collectOn)!==d.dueOn || p.collectOn<addCalendarDays(calendarDate(d.issuedOn),2))throw Error("SEPA invoice payment details incomplete");
  }
  if (
    net !== expectedNet ||
    vat !== Math.round(net * 0.19) ||
    gross !== net + vat
  )
    throw Error("Invoice totals mismatch");
  const country = ["deutschland", "germany", "de"].includes(
    o.invoiceCountry.trim().toLowerCase(),
  )
    ? "DE"
    : o.invoiceCountry.toUpperCase();
  if (!/^[A-Z]{2}$/.test(country))
    throw Error("Rechnungsland benötigt einen ISO-Ländercode.");
  if (country !== "DE")
    throw Error(
      "Auslandsrechnungen müssen vor dem Versand steuerlich geprüft werden.",
    );
  const start = berlinDate(o.serviceStartsAt!),
    end = berlinDate(new Date(Date.parse(o.serviceEndsAt!) - 1).toISOString());
  const result=`<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
<rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
<rsm:ExchangedDocument><ram:ID>${xml(d.number)}</ram:ID><ram:TypeCode>380</ram:TypeCode><ram:IssueDateTime><udt:DateTimeString format="102">${date(d.issuedOn)}</udt:DateTimeString></ram:IssueDateTime></rsm:ExchangedDocument>
<rsm:SupplyChainTradeTransaction><ram:IncludedSupplyChainTradeLineItem>
<ram:AssociatedDocumentLineDocument><ram:LineID>1</ram:LineID></ram:AssociatedDocumentLineDocument>
<ram:SpecifiedTradeProduct><ram:Name>Mitgliedszugang ${d.issuedOn >= "2026-12-07" ? "unternehmer-netzwerke.de" : "B2B Matching"}</ram:Name><ram:Description>${xml(o.cityPackage ? (o.cityPackage.nationwide ? "Bundesweiter Zugang zu allen Stadtnetzwerken (ohne Vereins- und geschlossene Netzwerke)" : `Stadtnetzwerke: ${o.cityPackage.networkNames.join(", ")}`) : "Portalnutzung und Vernetzung")}${d.referralMonths ? ` · ${d.referralMonths} Freimonat(e) aus Empfehlung` : ""}${d.calendar?` · ${d.calendar.days}/${d.calendar.calendarDays} Kalendertage`:""}</ram:Description></ram:SpecifiedTradeProduct>
<ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${amount(d.calendar?net:o.monthlyNetCents)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${d.calendar?"C62":"MON"}">${d.calendar?1:o.minimumTermMonths - (d.referralMonths || 0)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
<ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19.00</ram:RateApplicablePercent></ram:ApplicableTradeTax><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${amount(net)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement>
</ram:IncludedSupplyChainTradeLineItem>
<ram:ApplicableHeaderTradeAgreement><ram:SellerTradeParty><ram:ID>B2B-MATCHING-MOIG</ram:ID><ram:Name>Media Online Innovations Group, Inhaber: Martin Kelm</ram:Name><ram:PostalTradeAddress><ram:PostcodeCode>51371</ram:PostcodeCode><ram:LineOne>Im Weidenblech 25</ram:LineOne><ram:CityName>Leverkusen</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress><ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">DE295166016</ram:ID></ram:SpecifiedTaxRegistration></ram:SellerTradeParty>
<ram:BuyerTradeParty><ram:ID>${xml(o.orderedByUserId.slice(0, 8).toUpperCase())}</ram:ID><ram:Name>${xml(o.invoiceCompany)}</ram:Name><ram:PostalTradeAddress><ram:PostcodeCode>${xml(o.invoicePostalCode)}</ram:PostcodeCode><ram:LineOne>${xml(o.invoiceStreet)}</ram:LineOne><ram:CityName>${xml(o.invoiceCity)}</ram:CityName><ram:CountryID>${xml(country)}</ram:CountryID></ram:PostalTradeAddress></ram:BuyerTradeParty></ram:ApplicableHeaderTradeAgreement>
<ram:ApplicableHeaderTradeDelivery/>
<ram:ApplicableHeaderTradeSettlement>${d.directDebit?`<ram:CreditorReferenceID>${xml(d.directDebit.creditorId)}</ram:CreditorReferenceID>`:""}<ram:PaymentReference>${xml(d.number)}</ram:PaymentReference><ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>${d.directDebit?"59":"58"}</ram:TypeCode>${d.directDebit?"<ram:Information>SEPA-Lastschrift über Stripe</ram:Information>":"<ram:PayeePartyCreditorFinancialAccount><ram:IBANID>DE18202208000058886121</ram:IBANID><ram:AccountName>Media Online Innovations Group</ram:AccountName></ram:PayeePartyCreditorFinancialAccount><ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>SXPYDEHHXXX</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>"}</ram:SpecifiedTradeSettlementPaymentMeans>
<ram:ApplicableTradeTax><ram:CalculatedAmount>${amount(vat)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode><ram:BasisAmount>${amount(net)}</ram:BasisAmount><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19.00</ram:RateApplicablePercent></ram:ApplicableTradeTax>
<ram:BillingSpecifiedPeriod><ram:StartDateTime><udt:DateTimeString format="102">${date(start)}</udt:DateTimeString></ram:StartDateTime><ram:EndDateTime><udt:DateTimeString format="102">${date(end)}</udt:DateTimeString></ram:EndDateTime></ram:BillingSpecifiedPeriod>
<ram:SpecifiedTradePaymentTerms><ram:Description>${d.directDebit?"SEPA-Lastschrift ab Fälligkeit. Bitte nicht zusätzlich überweisen.":"14 Tage nach Rechnungsdatum ohne Abzug"}</ram:Description><ram:DueDateDateTime><udt:DateTimeString format="102">${date(d.dueOn)}</udt:DateTimeString></ram:DueDateDateTime>${d.directDebit?`<ram:DirectDebitMandateID>${xml(d.directDebit.mandateReference)}</ram:DirectDebitMandateID>`:""}</ram:SpecifiedTradePaymentTerms>
<ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>${amount(net)}</ram:LineTotalAmount><ram:ChargeTotalAmount>0.00</ram:ChargeTotalAmount><ram:AllowanceTotalAmount>0.00</ram:AllowanceTotalAmount><ram:TaxBasisTotalAmount>${amount(net)}</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">${amount(vat)}</ram:TaxTotalAmount><ram:GrandTotalAmount>${amount(gross)}</ram:GrandTotalAmount><ram:TotalPrepaidAmount>0.00</ram:TotalPrepaidAmount><ram:DuePayableAmount>${amount(gross)}</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation>
</ram:ApplicableHeaderTradeSettlement></rsm:SupplyChainTradeTransaction></rsm:CrossIndustryInvoice>`;
  return d.prepaidCents?result.replace('<ram:TotalPrepaidAmount>0.00</ram:TotalPrepaidAmount>',`<ram:TotalPrepaidAmount>${amount(d.prepaidCents)}</ram:TotalPrepaidAmount>`).replace(`<ram:DuePayableAmount>${amount(gross)}</ram:DuePayableAmount>`,`<ram:DuePayableAmount>${amount(gross-d.prepaidCents)}</ram:DuePayableAmount>`):result;
}
export async function zugferdInvoice(d: InvoiceData): Promise<Uint8Array> {
  const dir = await mkdtemp(join(tmpdir(), "b2b-invoice-"));
  try {
    const source = join(dir, "source.pdf"),
      pdfa = join(dir, "pdfa.pdf"),
      xmlFile = join(dir, "factur-x.xml"),
      out = join(dir, "invoice.pdf"),
      ps = join(dir, "pdfa.ps");
    const icc = process.env.B2B_SRGB_ICC || "/opt/b2b/srgb.icc",
      jar = process.env.B2B_ZUGFERD_JAR || "/opt/b2b/mustang.jar";
    await writeFile(source, await invoicePdf(d));
    await writeFile(xmlFile, invoiceXml(d));
    if (/[()\\\n\r]/.test(icc)) throw Error("Invalid ICC path");
    await writeFile(
      ps,
      `/ICCProfile (${icc}) def\n[/_objdef {icc_PDFA} /type /stream /OBJ pdfmark\n[{icc_PDFA} << /N 3 >> /PUT pdfmark\n[{icc_PDFA} ICCProfile (r) file /PUT pdfmark\n[/_objdef {OutputIntent_PDFA} /type /dict /OBJ pdfmark\n[{OutputIntent_PDFA} << /Type /OutputIntent /S /GTS_PDFA1 /DestOutputProfile {icc_PDFA} /OutputConditionIdentifier (sRGB) >> /PUT pdfmark\n[{Catalog} << /OutputIntents [ {OutputIntent_PDFA} ] >> /PUT pdfmark\n`,
    );
    const options = {
      timeout: 120_000,
      maxBuffer: 4_000_000,
      windowsHide: true,
      cwd: dir,
    };
    await run(
      process.env.B2B_GHOSTSCRIPT || "gs",
      [
        "-dSAFER",
        `--permit-file-read=${icc}`,
        "-dBATCH",
        "-dNOPAUSE",
        "-dPDFA=3",
        "-sDEVICE=pdfwrite",
        "-sColorConversionStrategy=RGB",
        "-dPDFACompatibilityPolicy=1",
        `-sOutputFile=${pdfa}`,
        ps,
        source,
      ],
      options,
    );
    const java = process.env.B2B_JAVA || "java";
    const combined = await run(
      java,
      [
        "-Xmx512m",
        "-jar",
        jar,
        "--action",
        "combine",
        "--source",
        pdfa,
        "--source-xml",
        xmlFile,
        "--out",
        out,
        "--format",
        "zf",
        "--version",
        "2",
        "--profile",
        "e",
        "--no-additional-attachments",
        "--disable-file-logging",
      ],
      options,
    );
    // The CLI catches combination errors and can exit successfully without a file.
    try {
      await readFile(out);
    } catch {
      throw Object.assign(new Error("--action combine did not produce a PDF"), {
        stderr: combined.stderr,
        stdout: combined.stdout,
      });
    }
    const report = await run(
      java,
      [
        "-Xmx512m",
        "-jar",
        jar,
        "--action",
        "validate",
        "--source",
        out,
        "--disable-file-logging",
      ],
      options,
    );
    const summaries = [
      ...report.stdout.matchAll(/<summary\s+status=["']([^"']+)["']/g),
    ];
    const pdfReport =
      /<pdf\b[^>]*>([\s\S]*?)<\/pdf>/.exec(report.stdout)?.[1] || "";
    if (
      !summaries.length ||
      summaries.some((s) => s[1] !== "valid") ||
      !pdfReport ||
      /isCompliant[=\s"'>:]+false|status=["']invalid/i.test(pdfReport) ||
      !(
        /isCompliant[=\s"'>:]+true/i.test(pdfReport) ||
        /<summary\s+status=["']valid["']/.test(pdfReport)
      )
    )
      throw Error("ZUGFeRD validation did not confirm validity");
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
