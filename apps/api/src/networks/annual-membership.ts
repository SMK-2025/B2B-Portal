import { BadRequestException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { NetworkRecord, NetworkOrderRecord } from "../core/domain";
import { emailAddress, requiredText } from "../core/validation";
import {contributionPolicy,contributionPrice} from "./member-contribution";
import {applyMonthlySepa,monthlySepaOffer} from "../payments/sepa-policy";
import {
  addCalendarDays,
  invoiceSchedule,
  berlinMidnight,
} from "./invoice-schedule";
import {
  allProductModuleIds,
  expandNetworkModules,
} from "./network-module-catalog";
export const fullPortalModules = () =>
  expandNetworkModules(allProductModuleIds());
export function memberPrice(network: NetworkRecord) {
  return (
    network.settings.memberMonthlyNetCents ??
    (network.slug === "bayer-giants" ? 4400 : 6900)
  );
}
export function pricing(network: NetworkRecord, selected?:unknown) {
  const contribution=contributionPolicy(network);
  const monthlyNetCents = contributionPrice(network,selected) ?? memberPrice(network),
    annualNetCents =
      monthlyNetCents * (network.settings.memberBilling?.months || 12),
    vatCents = Math.round((annualNetCents * 19) / 100);
  return {
    monthlyNetCents,
    annualNetCents,
    vatCents,
    grossCents: annualNetCents + vatCents,
    months: network.settings.memberBilling?.months || 12,
    billing: network.settings.memberBilling || null,
    vatPercent: 19,
    currency: "EUR",
    monthlySepa: monthlySepaOffer(network,monthlyNetCents),
    ...(contribution ? {contribution:{fixed:true,minimumMonthlyNetCents:contribution.minimumMonthlyNetCents,selectedMonthlyNetCents:monthlyNetCents,version:contribution.version}} : {}),
  };
}
export function validMemberPrice(value: unknown) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > 100_000_000
  )
    throw new BadRequestException(
      "Mitgliedspreis muss als gültiger Netto-Centbetrag angegeben werden.",
    );
  return value;
}
export function annualOrder(
  network: NetworkRecord,
  userId: string,
  input: Record<string, unknown>,
  operatorMandate?: { reference: string },
  freeLaunch = false,
): NetworkOrderRecord {
  if (network.status !== "active")
    throw new BadRequestException(
      "Das Partnernetzwerk muss vor einer kostenpflichtigen Mitgliederbuchung vollständig aktiviert sein.",
    );
  const contribution=contributionPolicy(network);
  const quote = pricing(network,contribution ? input.acceptedMonthlyNetCents : undefined);
  if(contribution && !operatorMandate && input.acceptedContributionVersion!==contribution.version)
    throw new BadRequestException("Das Beitragsmodell wurde geändert. Bitte die Konditionen neu laden und bestätigen.");
  const policy = network.settings.memberBilling;
  if (
    !operatorMandate && !freeLaunch &&
    policy?.automaticInvoices &&
    input.pdfInvoiceAccepted !== true &&
    input.pdfInvoiceAccepted !== "on"
  )
    throw new BadRequestException(
      "Bitte den Rechnungsversand als PDF an die Rechnungs-E-Mail bestätigen.",
    );
  if (policy && input.acceptedBillingVersion !== policy.version)
    throw new BadRequestException(
      "Die Abrechnungseinstellungen wurden geändert. Bitte neu laden und die aktuellen Bedingungen bestätigen.",
    );
  if (
    !operatorMandate &&
    ((!freeLaunch && input.paymentObligationAccepted !== true) ||
      input.termsAccepted !== true ||
      input.authorityConfirmed !== true)
  )
    throw new BadRequestException(
      "Bitte Jahresbuchung, Vertragsbedingungen und geschäftliche Berechtigung ausdrücklich bestätigen.",
    );
  if (input.acceptedMonthlyNetCents !== quote.monthlyNetCents)
    throw new BadRequestException(
      "Der Mitgliedspreis wurde geändert. Bitte den aktuellen Preis neu laden und bestätigen.",
    );
  const now = new Date(),
    end = new Date(now);
  end.setUTCMonth(end.getUTCMonth() + quote.months);
  if (end.getUTCDate() !== now.getUTCDate()) end.setUTCDate(0);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  if (!freeLaunch && policy?.paidThrough && today > policy.paidThrough)
    throw new BadRequestException(
      "Dieser Abrechnungszeitraum ist abgelaufen. Bitte den Betreiber kontaktieren.",
    );
  const schedule = policy?.freeUntil ? invoiceSchedule(policy.freeUntil) : null;
  const serviceStart = policy?.paidFrom
    ? berlinMidnight(policy.paidFrom)
    : now.toISOString();
  const serviceEnd = policy?.paidThrough
    ? berlinMidnight(addCalendarDays(policy.paidThrough, 1))
    : end.toISOString();
  const order: NetworkOrderRecord = {
    id: randomUUID(),
    kind: "member_annual",
    networkId: network.id,
    orderedByUserId: userId,
    invoiceCompany: requiredText(
      input.legalName,
      "Rechtlicher Firmenname",
      2,
      200,
    ),
    invoiceContact: freeLaunch ? "" : requiredText(
      input.invoiceContact,
      "Rechnungskontakt",
      3,
      160,
    ),
    invoiceEmail: freeLaunch ? "" : emailAddress(input.invoiceEmail),
    invoiceStreet: freeLaunch ? "" : requiredText(
      input.invoiceStreet,
      "Rechnungsstraße und Hausnummer",
      3,
      200,
    ),
    invoicePostalCode: freeLaunch ? "" : requiredText(
      input.invoicePostalCode,
      "Rechnungs-Postleitzahl",
      2,
      20,
    ),
    invoiceCity: freeLaunch ? "" : requiredText(input.invoiceCity, "Rechnungsort", 2, 120),
    invoiceCountry: freeLaunch ? "" : requiredText(input.invoiceCountry, "Rechnungsland", 2, 100),
    invoiceVatId:
      typeof input.invoiceVatId === "string"
        ? input.invoiceVatId.trim().slice(0, 50)
        : "",
    billingCycle: "annual",
    purchaseOrderReference:
      typeof input.purchaseOrderReference === "string"
        ? input.purchaseOrderReference.trim().slice(0, 120)
        : null,
    participantCount: 1,
    selectedModules: allProductModuleIds(),
    pricingMode: "complete",
    moduleUnitPrices: {},
    monthlyNetCents: quote.monthlyNetCents,
    annualNetCents: quote.annualNetCents,
    vatCents: quote.vatCents,
    grossCents: quote.grossCents,
    setupNetCents: 0,
    minimumTermMonths: quote.months,
    ...(policy
      ? {
          billingPolicy: {
            version: policy.version,
            acceptedAt: now.toISOString(),
            ...(policy.automaticInvoices
              ? { pdfConsentAt: now.toISOString() }
              : {}),
            freeUntil: policy.freeUntil,
            invoiceDate: schedule?.invoiceDate || today,
            paymentDueDate:
              schedule?.paymentDueDate || addCalendarDays(today, 14),
            autoRenew: false,
            renewalMonths: policy.renewalMonths,
            renewalDeadline: null,
            renewalInvoiceDate: null,
            automaticInvoices: policy.automaticInvoices,
          },
        }
      : {}),
      termsVersion: contribution ? "agb-2026-12-07-festpreis" : "agb-2026-11-19",
    pricingVersion: "member-flat-annual-2026-10-19",
    // The operator's documented mandate is not a member's online acceptance.
    authorityConfirmed: !operatorMandate,
    termsAccepted: !operatorMandate,
    paymentObligationAccepted: !operatorMandate,
    ...(operatorMandate
      ? {
          manualServiceInvoice: true,
          termsVersion: "operator-mandate",
          purchaseOrderReference: operatorMandate.reference,
        }
      : {}),
    status: "accepted",
    submittedAt: now.toISOString(),
    decidedAt: now.toISOString(),
    decidedByUserId: null,
    paymentStatus: "open",
    paymentDueAt: policy
      ? new Date(
          Date.parse(
            berlinMidnight(
              addCalendarDays(
                schedule?.paymentDueDate || addCalendarDays(today, 14),
                1,
              ),
            ),
          ) - 1,
        ).toISOString()
      : null,
    paidAt: null,
    serviceStartsAt: serviceStart,
    serviceEndsAt: serviceEnd,
    invoiceSentAt: null,
    invoiceReference: null,
  };
  applyMonthlySepa(order, network, input, !!operatorMandate, freeLaunch);
  return order;
}
