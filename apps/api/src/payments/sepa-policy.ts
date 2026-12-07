import { BadRequestException } from "@nestjs/common";
import type { NetworkRecord, NetworkOrderRecord } from "../core/domain";

export const SEPA_TERMS = "sepa-monthly-2026-12-07-v1";
export function stripeSepaConfigured() {
  return process.env.STRIPE_SEPA_ENABLED === "true" &&
    !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_WEBHOOK_SECRET;
}
/** Fixed seasonal periods and free-start contracts retain their existing agreement. */
export function monthlySepaOffer(network: NetworkRecord) {
  const b = network.settings.memberBilling;
  const eligible = network.settings.memberPaymentModel !== "network" &&
    network.settings.memberMonthlyNetCents !== 0 &&
    network.settings.billingMode !== "cooperation_free" && !b?.paidFrom && !b?.paidThrough &&
    !b?.freeUntil && (b?.months || 12) === 12;
  return { available: eligible && stripeSepaConfigured(), version: SEPA_TERMS, months: 12 };
}
export function applyMonthlySepa(order: NetworkOrderRecord, network: NetworkRecord, input: Record<string, unknown>, operator = false, free = false) {
  if (input.paymentPlan === undefined || input.paymentPlan === "annual_invoice") return;
  if (input.paymentPlan !== "sepa_monthly" || !monthlySepaOffer(network).available || operator || free)
    throw new BadRequestException("Monatliche SEPA-Zahlung ist für diese Buchung noch nicht verfügbar.");
  if (input.acceptedSepaVersion !== SEPA_TERMS || input.monthlyPaymentAccepted !== true)
    throw new BadRequestException("Bitte monatliche Zahlung und unveränderte zwölfmonatige Vertragslaufzeit bestätigen.");
  if (order.monthlyNetCents <= 0 || !Number.isSafeInteger(order.monthlyNetCents))
    throw new BadRequestException("Ungültiger Monatsbeitrag.");
  const monthlyVatCents = Math.round(order.monthlyNetCents * 19 / 100);
  if (input.acceptedSepaMonthlyGrossCents !== order.monthlyNetCents + monthlyVatCents)
    throw new BadRequestException("Bitte die aktuelle monatliche Bruttorate erneut bestätigen.");
  if (!/^(de|deutschland|germany)$/i.test(order.invoiceCountry.trim()))
    throw new BadRequestException("Die monatliche Abrechnung ist zunächst für Rechnungsadressen in Deutschland verfügbar.");
  order.paymentPlan = "sepa_monthly";
  order.termsVersion = "agb-2026-12-07-sepa";
  order.vatCents = monthlyVatCents * order.minimumTermMonths;
  order.grossCents = (order.monthlyNetCents + monthlyVatCents) * order.minimumTermMonths;
  order.sepa = {
    version: SEPA_TERMS, acceptedAt: new Date().toISOString(), status: "mandate_pending",
    monthlyVatCents, monthlyGrossCents: order.monthlyNetCents + monthlyVatCents,
    invoices: [],
  };
  order.paymentDueAt = null;
  // Never send the former annual advance invoice in addition to monthly collections.
  if (order.billingPolicy) order.billingPolicy.automaticInvoices = false;
}
