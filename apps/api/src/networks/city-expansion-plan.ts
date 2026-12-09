import { BadRequestException, ConflictException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { calendarSepaPlan } from "../payments/calendar-months";
import { calendarDate } from "./invoice-schedule";

export const CITY_EXPANSION_VERSION = "city-expansion-common-term-v1";

/** These inputs must come from the authenticated account and the durable billing
 * ledger, never from checkout fields supplied by the browser. All dates are
 * Berlin calendar dates; intervals are half-open. */
export interface ExistingCityBooking {
  orderId: string;
  kind: "city" | "club" | "private";
  citySlugs: string[];
  nationwide: boolean;
  from: string;
  until: string;
  /** Changes to these sources invalidate an earlier offer. */
  revision: string;
}
export interface ExistingCityInvoice {
  orderId: string;
  invoiceId: string;
  from: string;
  until: string;
  netCents: number;
  vatCents: number;
  grossCents: number;
  status: "paid" | "processing" | "open" | "review";
}
export interface CityExpansionInput {
  accountId: string;
  startsOn: string;
  activeCitySlugs: string[];
  /** Additional cities, not the existing selection. */
  additionalCitySlugs: unknown;
  blockedCitySlugs: string[];
  existingBookings: ExistingCityBooking[];
  existingInvoices: ExistingCityInvoice[];
  existingCreditBalances?:Array<{orderId:string;grossCents:number;revision:string}>;
}

const fail = (message: string): never => { throw new BadRequestException(message); };
const days = (from: string, until: string) =>
  (Date.parse(calendarDate(until) + "T12:00:00Z") - Date.parse(calendarDate(from) + "T12:00:00Z")) / 86_400_000;
const roundPart = (cents: number, numerator: number, denominator: number) => {
  // BigInt avoids floating point and intermediate multiplication overflow.
  const c = BigInt(cents), n = BigInt(numerator), d = BigInt(denominator);
  return Number((2n * c * n + d) / (2n * d));
};
function uniqueSlugs(raw: unknown, label: string) {
  if (!Array.isArray(raw) || raw.length > 100 || raw.some(v => typeof v !== "string" || !v || v.length > 120) || new Set(raw).size !== raw.length)
    return fail(label + " enthält ungültige oder doppelte Städte.");
  return (raw as string[]).slice().sort();
}
function money(value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 100_000_000)
    fail("Ungültiger Rechnungsbetrag. Bestehende Abrechnung bitte prüfen.");
}

/** Pure, non-mutating proposal. It cannot grant access, alter an old contract,
 * cancel a collection, issue a credit note or call Stripe. Booking must freeze
 * this proposal together with its source revisions in a durable transaction. */
export function cityExpansionPlan(input: CityExpansionInput) {
  if (!input.accountId || input.accountId.length > 200) fail("Mitgliedskonto fehlt.");
  const startsOn = calendarDate(input.startsOn);
  const catalog = uniqueSlugs(input.activeCitySlugs, "Stadtkatalog");
  if (!catalog.length) fail("Zurzeit sind keine Stadtnetzwerke verfügbar.");
  const additions = uniqueSlugs(input.additionalCitySlugs, "Stadtauswahl");
  if (!additions.length) fail("Bitte mindestens ein weiteres Stadtnetzwerk auswählen.");
  const blocked = new Set(uniqueSlugs(input.blockedCitySlugs, "Zugangssperren"));
  for (const slug of additions) {
    if (!catalog.includes(slug)) fail("Nur aktive Stadtnetzwerke können hinzugebucht werden. Vereins- und geschlossene Netzwerke sind ausgeschlossen.");
    if (blocked.has(slug)) throw new ConflictException("Für eine ausgewählte Stadt besteht eine Zugangssperre. Bitte den Betreiber kontaktieren.");
  }
  const sources = input.existingBookings.filter(b => b.kind === "city");
  const sourceIds = new Set<string>();
  for (const b of sources) {
    if (!b.orderId || !b.revision || sourceIds.has(b.orderId)) fail("Bestehende Buchungen sind nicht eindeutig zugeordnet.");
    sourceIds.add(b.orderId);
    calendarDate(b.from); calendarDate(b.until);
    if (b.from >= b.until) fail("Ungültige bestehende Laufzeit.");
    uniqueSlugs(b.citySlugs, "Bestehende Buchung");
  }
  const active = sources.filter(b => b.from <= startsOn && b.until > startsOn);
  if (active.some(b => !b.citySlugs.length || b.citySlugs.some(s => !catalog.includes(s))))
    throw new ConflictException("Eine bestehende Stadtbuchung enthält nicht mehr verfügbare Netzwerke. Bitte vor einer Neubuchung prüfen.");
  if (sources.some(b => b.from > startsOn))
    throw new ConflictException("Es gibt bereits eine zukünftige Stadtbuchung. Bitte vor einer Erweiterung abgleichen.");
  if (active.some(b => b.nationwide))
    throw new ConflictException("Dein Zugang umfasst bereits alle Stadtnetzwerke.");
  const existing = new Set(active.flatMap(b => b.citySlugs).filter(s => catalog.includes(s)));
  if (additions.some(s => existing.has(s))) fail("Ein ausgewähltes Stadtnetzwerk ist bereits gebucht.");
  const selectedSlugs = [...new Set([...existing, ...additions])].sort();
  const nationwide = selectedSlugs.length >= 10;
  const coveredSlugs = nationwide ? catalog.slice() : selectedSlugs.slice();
  // A nationwide package is not a way to silently circumvent local blocks.
  const blockedSlugs = coveredSlugs.filter(s => blocked.has(s));
  const monthlyNetCents = nationwide ? 14900 : selectedSlugs.length * 990;
  const calendar = calendarSepaPlan(startsOn, monthlyNetCents);
  if (active.some(b => b.until > calendar.endsBefore))
    throw new ConflictException("Eine bestehende Buchung läuft länger als die neue gemeinsame Laufzeit. Bitte die verbleibenden Ansprüche vor einer Neubuchung prüfen.");
  const relevantIds = new Set(active.map(b => b.orderId));
  const seenInvoices = new Set<string>();
  const credits: Array<{orderId: string; invoiceId: string; from: string; until: string; netCents: number; vatCents: number; grossCents: number}> = [];
  for (const i of input.existingInvoices) {
    // Neither club invoices nor another account's unrelated invoices can be
    // counted as a city credit. The caller must enforce invoice ownership too.
    if (!relevantIds.has(i.orderId)) continue;
    if (!i.invoiceId || seenInvoices.has(i.invoiceId)) fail("Eine Bestandsrechnung wurde doppelt zugeordnet.");
    seenInvoices.add(i.invoiceId);
    calendarDate(i.from); calendarDate(i.until);
    if (i.from >= i.until) fail("Ungültiger Rechnungszeitraum.");
    money(i.netCents); money(i.vatCents); money(i.grossCents);
    if (i.grossCents !== i.netCents + i.vatCents) fail("Bestandsrechnung ist rechnerisch nicht stimmig.");
    const source = active.find(b => b.orderId === i.orderId)!;
    if (i.from < source.from || i.until > source.until) fail("Rechnungszeitraum liegt außerhalb der bestehenden Buchung.");
    const from = i.from > startsOn ? i.from : startsOn;
    const until = i.until < calendar.endsBefore ? i.until : calendar.endsBefore;
    if (from >= until) continue;
    if (credits.some(c => c.orderId === i.orderId && c.from < until && c.until > from))
      throw new ConflictException("Bestehende Rechnungen überschneiden sich. Vor der Anrechnung bitte die Abrechnung prüfen.");
    if (i.status !== "paid")
      throw new ConflictException("Für einen überlappenden Zeitraum ist eine Zahlung noch offen oder in Bearbeitung. Bitte erst den Zahlungsstatus abgleichen; es wird nicht doppelt gebucht.");
    const periodDays = days(i.from, i.until), overlapDays = days(from, until);
    const netCents = roundPart(i.netCents, overlapDays, periodDays);
    // Complement of the already consumed share retains every paid cent,
    // including the original invoice's VAT rounding.
    const grossCents = roundPart(i.grossCents, overlapDays, periodDays);
    credits.push({orderId: i.orderId, invoiceId: i.invoiceId, from, until, netCents, vatCents: grossCents - netCents, grossCents});
  }
  credits.sort((a,b) => a.invoiceId.localeCompare(b.invoiceId));
  const creditNetCents = credits.reduce((s,c) => s+c.netCents,0);
  const creditVatCents = credits.reduce((s,c) => s+c.vatCents,0);
  const balances=input.existingCreditBalances||[],balanceIds=new Set<string>();
  for(const b of balances){money(b.grossCents);if(!relevantIds.has(b.orderId)||!b.revision||balanceIds.has(b.orderId))fail("Ungültige Guthabenzuordnung.");balanceIds.add(b.orderId);}
  const carryForwardCredits=balances.slice().sort((a,b)=>a.orderId.localeCompare(b.orderId));
  const carryForwardGrossCents=balances.reduce((n,b)=>n+b.grossCents,0);
  const creditGrossCents = creditNetCents + creditVatCents+carryForwardGrossCents;
  money(creditGrossCents);
  const remainingGrossCents = calendar.grossCents - creditGrossCents;
  const sourceRevisions = active.map(b => ({orderId:b.orderId, revision:b.revision})).sort((a,b)=>a.orderId.localeCompare(b.orderId));
  const result = {
    version: CITY_EXPANSION_VERSION, accountId: input.accountId, startsOn,
    endsBefore: calendar.endsBefore, minimumTermMonths: 12,
    additionalSlugs: additions, selectedSlugs, coveredSlugs, blockedSlugs,
    nationwide, monthlyNetCents, calendar, sourceRevisions, credits,
    creditNetCents, creditVatCents, creditGrossCents,
    carryForwardCredits,carryForwardGrossCents,
    remainingGrossCents: Math.max(0,remainingGrossCents),
    refundGrossCents: Math.max(0,-remainingGrossCents),
    // An actual credit note / offset must be issued before these amounts can
    // become a collection schedule. No old invoice is rewritten in place.
    requiresCreditNotes: credits.length > 0,
  };
  return {...result, quoteHash: createHash("sha256").update(JSON.stringify(result)).digest("hex")};
}
