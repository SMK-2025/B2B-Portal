import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { NetworkOrderRecord } from "../core/domain";
import type {CalendarSepaPeriod} from "../payments/calendar-months";
export type InvoiceData = {
  prepaidCents?:number;
  creditNote?:{originalNumber:string;originalIssuedOn:string;roundingCents:number;creditGrossCents:number};
  calendar?:CalendarSepaPeriod;
  directDebit?:{mandateReference:string;creditorId:string;collectOn:string;last4:string};
  referralMonths?: number;
  number: string;
  issuedOn: string;
  dueOn: string;
  order: NetworkOrderRecord;
};
const money = (n: number) =>
  (n / 100).toLocaleString("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + " EUR";
export async function invoicePdf(data: InvoiceData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const page = doc.addPage([595.28, 841.89]),
    regular = await doc.embedFont(
      await readFile(join(__dirname, "../../assets/NotoSans-Regular.ttf")),
      { subset: true },
    ),
    bold = await doc.embedFont(
      await readFile(join(__dirname, "../../assets/NotoSans-Bold.ttf")),
      { subset: true },
    );
  const supported = new Set(regular.getCharacterSet());
  const ink = rgb(0.16, 0.15, 0.25),
    accent = rgb(0.39, 0.49, 0.95);
  const clean = (s: string) => {
    const normalized = s
      .normalize("NFC")
      .replace(/[–—]/g, "-")
      .replace(/[„“”]/g, '"')
      .replace(/[‘’]/g, "'");
    if ([...normalized].some((char) => !supported.has(char.codePointAt(0)!)))
      throw Error(
        "Rechnungsdaten enthalten Zeichen, die mit der eingebundenen Schrift nicht verlustfrei dargestellt werden können.",
      );
    return normalized;
  };
  const write = (
    s: string,
    x: number,
    y: number,
    size = 10,
    strong = false,
    right = false,
  ) => {
    const font = strong ? bold : regular;
    s = clean(s);
    page.drawText(s, {
      x: right ? x - font.widthOfTextAtSize(s, size) : x,
      y,
      size,
      font,
      color: ink,
    });
  };
  const date = (s: string) =>
    new Date(s.length === 10 ? s + "T12:00:00Z" : s).toLocaleDateString(
      "de-DE",
      { timeZone: "Europe/Berlin" },
    );
  const logo = await doc.embedPng(
    await readFile(join(__dirname, data.issuedOn >= "2026-12-07" ? "../../assets/unternehmer-netzwerke-logo.png" : "../../assets/b2b-logo.png")),
  );
  page.drawRectangle({ x: 0, y: 835, width: 596, height: 7, color: accent });
  page.drawImage(logo, { x: 42, y: 754, width: 216, height: 216 * logo.height / logo.width });
  write(data.creditNote?"RECHNUNGSKORREKTUR":"RECHNUNG", 553, 789, data.creditNote?10:13, true, true);
  write("Digitales Netzwerkpartner-Portal", 553, 768, 9, false, true);
  write("Tel.: 0214/330140-60", 553, 711, 9, false, true);
  write("mail@media-online-innovations.group", 553, 695, 9, false, true);
  write("media-online-innovations.group", 553, 679, 9, false, true);
  write("RECHNUNG AN", 42, 634, 8, true);
  const o = data.order;
  let recipientY = 615;
  for (const [i, s] of [
    o.invoiceCompany,
    o.invoiceContact,
    o.invoiceStreet,
    `${o.invoicePostalCode} ${o.invoiceCity}`,
    o.invoiceCountry,
  ].entries()) {
    if (!s.trim()) continue;
    // Wrap long names and addresses within the recipient column.
    const words = clean(s).split(/\s+/);
    let row = "",
      lines: string[] = [];
    for (const word of words) {
      if (regular.widthOfTextAtSize(row + " " + word, 10) > 265) {
        lines.push(row);
        row = word;
      } else row += (row ? " " : "") + word;
    }
    lines.push(row);
    if (
      lines.length > 2 ||
      lines.some((line) => regular.widthOfTextAtSize(line, 10) > 265)
    )
      throw Error(
        "Rechnungsadresse passt nicht vollständig in das Layout. Bitte vor dem Versand prüfen.",
      );
    for (const line of lines) {
      if (recipientY < 475) throw Error("Rechnungsadresse passt nicht vollständig in das Layout. Bitte vor dem Versand prüfen.");
      write(line, 42, recipientY, 10, i === 0);
      recipientY -= 14;
    }
  }
  [
    [data.creditNote?"Korrekturbeleg":"Rechnungsnummer", data.number],
    ["Rechnungsdatum", date(data.issuedOn)],
    ["Kundennummer", o.orderedByUserId.slice(0, 8).toUpperCase()],
    [data.creditNote?"Verrechnung":data.directDebit?"Einzug ab":"Zahlbar bis", data.creditNote?"Neues Stadtpaket":date(data.dueOn)],
  ].forEach(([label, value], i) => {
    write(label, 553, 642 - i * 29, 8, false, true);
    write(value, 553, 629 - i * 29, 10, i === 0, true);
  });
  write(data.creditNote?"Rechnungskorrektur":data.calendar?"Monatsrechnung":"Rechnung", 42, 452, 26, true);
  write(data.issuedOn >= "2026-12-07" ? "Mitgliedszugang unternehmer-netzwerke.de" : "Mitgliedszugang B2B Matching", 42, 428, 13, true);
  const lastDay = new Date(Date.parse(o.serviceEndsAt!) - 1).toISOString();
  write(
    `Leistungszeitraum: ${date(o.serviceStartsAt!)} bis ${date(lastDay)}`,
    42,
    407,
  );
  page.drawRectangle({
    x: 42,
    y: 352,
    width: 511,
    height: 30,
    color: rgb(0.94, 0.95, 0.99),
  });
  write("Leistung", 52, 363, 9, true);
  write(data.creditNote?"Anteil":data.calendar?"Tage":"Monate", 384, 363, 9, true, true);
  write(data.creditNote?"Netto / Anteil":"Netto / Monat", 465, 363, 9, true, true);
  write("Netto", 543, 363, 9, true, true);
  write(data.creditNote?"Anrechnung nicht genutzter Mitgliedschaft":data.order.cityPackage ? (data.order.cityPackage.nationwide ? "Bundesweiter Zugang zu allen Stadtnetzwerken" : `Zugang zu ${data.order.cityPackage.selectedSlugs.length} Stadtnetzwerken`) : "Portalnutzung und Vernetzung", 52, 332, 10, true);
  if (data.referralMonths) write(`Berücksichtigt: ${data.referralMonths} Freimonat(e) aus Empfehlung`, 52, 314, 9);
  write(data.calendar?`${data.calendar.days}/${data.calendar.calendarDays}`:String(o.minimumTermMonths - (data.referralMonths || 0)), 384, 332, 10, false, true);
  write(money(o.monthlyNetCents), 465, 332, 10, false, true);
  write(money(o.annualNetCents!), 543, 332, 10, false, true);
  write("Nettobetrag", 454, 291, 10, false, true);
  write(money(o.annualNetCents!), 543, 291, 10, false, true);
  write("Umsatzsteuer 19 %", 454, 267, 10, false, true);
  write(money(o.vatCents!), 543, 267, 10, false, true);
  write("Gesamtbetrag", 330, 233, 12, true);
  write(money(o.grossCents!), 543, 233, 15, true, true);
  if(data.creditNote){
    write(`Bezug: ${data.creditNote.originalNumber} vom ${date(data.creditNote.originalIssuedOn)}`,42,313,8);
    if(data.creditNote.roundingCents){write("Centgenaue Rundung",454,213,9,false,true);write(money(data.creditNote.roundingCents),543,213,9,false,true);}
    write("Guthaben zur Verrechnung",42,188,11,true);write(money(data.creditNote.creditGrossCents),543,188,12,true,true);
    write("Das Guthaben wird mit dem neu gebuchten Stadtnetzwerk-Paket verrechnet.",42,162,9);
    write("Keine erneute Zahlung und kein zusätzlicher Überweisungsauftrag erforderlich.",42,144,9);
  }else if(data.prepaidCents){
    write("Verrechnetes Guthaben",454,213,9,false,true);write("- "+money(data.prepaidCents),543,213,9,false,true);
    write("Offener Betrag",42,187,11,true);write(money(o.grossCents!-data.prepaidCents),543,187,12,true,true);
    write(o.grossCents===data.prepaidCents?"Vollständig durch Guthaben gedeckt. Kein Einzug erforderlich.":`SEPA-Einzug ab ${date(data.dueOn)}. Bitte nicht zusätzlich überweisen.`,42,163,9);
    if(data.directDebit){write(`Mandatsreferenz: ${data.directDebit.mandateReference}`,42,144,8);write(`Gläubiger-ID: ${data.directDebit.creditorId} · Konto endet auf ${data.directDebit.last4}`,42,127,8);}
  }else{
  write(
    data.directDebit?`SEPA-Einzug ab ${date(data.dueOn)}. Bitte nicht zusätzlich überweisen.`:`Bitte bis ${date(data.dueOn)} überweisen. Verwendungszweck: ${data.number}`,
    42,
    191,
    9,
  );
  if(data.directDebit){
    write(`Mandatsreferenz: ${data.directDebit.mandateReference}`,42,170,9);
    write(`Gläubiger-ID: ${data.directDebit.creditorId}`,42,153,9);
    write(`Konto endet auf ${data.directDebit.last4} · Zahlungsabwicklung über Stripe`,42,136,9);
  }else{
    write("Media Online Innovations Group · Banking Circle (Vivid)", 42, 170, 10);
    write("IBAN: DE18 2022 0800 0058 8861 21", 42, 153, 10, true);
    write("BIC: SXPYDEHHXXX", 42, 136, 10);
  }
  }
  write("Media Online Innovations Group, Inhaber: Martin Kelm", 42, 89, 8);
  write(
    "Im Weidenblech 25 · 51371 Leverkusen · USt-IdNr.: DE295166016",
    42,
    75,
    8,
  );
  write(
    "mail@media-online-innovations.group · media-online-innovations.group",
    42,
    61,
    8,
  );
  write("Seite 1 / 1", 553, 38, 8, false, true);
  return doc.save();
}
