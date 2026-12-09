import { BadRequestException } from "@nestjs/common";
import type { NetworkRecord, NetworkOrderRecord } from "../core/domain";
import {calendarSepaPlan,CALENDAR_SEPA_VERSION,berlinCalendarDate} from "./calendar-months";
import {berlinMidnight} from "../networks/invoice-schedule";
import {calendarBillingReady} from "./calendar-readiness";

export const SEPA_TERMS = CALENDAR_SEPA_VERSION;
export function stripeSepaConfigured() {
  const isolated=process.env.NODE_ENV==="test"&&/^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY||"")&&process.env.STRIPE_ALLOW_SANDBOX_MUTATIONS==="yes";
  return process.env.STRIPE_SEPA_ENABLED === "true" &&
    process.env.STRIPE_SEPA_CALENDAR_ENABLED === "true" && process.env.STRIPE_SEPA_COLLECTIONS_ENABLED === "true" &&
    /^[A-Z]{2}\d{2}[A-Z0-9]{4,31}$/.test(process.env.STRIPE_SEPA_CREDITOR_ID||"") &&
    (/^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY||"")||isolated) && !!process.env.STRIPE_WEBHOOK_SECRET &&
    (!!process.env.SENDGRID_API_KEY&&!!process.env.MAIL_FROM_EMAIL || isolated) && (calendarBillingReady() || isolated);
}
/** Fixed seasonal periods and free-start contracts retain their existing agreement. */
export function monthlySepaOffer(network: NetworkRecord,monthlyNetCents=network.settings.memberMonthlyNetCents??6900) {
  const b = network.settings.memberBilling;
  const eligible = network.settings.memberPaymentModel !== "network" &&
    network.settings.memberMonthlyNetCents !== 0 &&
    network.settings.billingMode !== "cooperation_free" && !b?.paidFrom && !b?.paidThrough &&
    !b?.freeUntil && (b?.months || 12) === 12;
  return { available: eligible && stripeSepaConfigured(), version: SEPA_TERMS, months: 12,
    ...(eligible&&monthlyNetCents>0?{calendar:calendarSepaPlan(berlinCalendarDate(new Date()),monthlyNetCents)}:{}) };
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
  const plan=calendarSepaPlan(berlinCalendarDate(new Date()),order.monthlyNetCents);
  if(input.acceptedSepaCalendarStart!==plan.startsOn || input.acceptedSepaGrossCents!==plan.grossCents || input.pdfInvoiceAccepted!==true)
    throw new BadRequestException("Bitte den aktuellen Kalenderzeitraum, Gesamtbetrag und eigenen PDF-Rechnungsversand erneut bestätigen.");
  order.paymentPlan = "sepa_monthly";
  order.termsVersion = "agb-2026-12-09-sepa-kalender";
  order.annualNetCents=plan.netCents;order.vatCents=plan.vatCents;order.grossCents=plan.grossCents;
  order.serviceStartsAt=berlinMidnight(plan.startsOn);order.serviceEndsAt=berlinMidnight(plan.endsBefore);
  order.sepa = {
    version: SEPA_TERMS, acceptedAt: new Date().toISOString(), status: "mandate_pending",
    monthlyVatCents, monthlyGrossCents: order.monthlyNetCents + monthlyVatCents,
    invoices: [],calendarPlan:plan,
  };
  order.paymentDueAt = null;
  // Never send the former annual advance invoice in addition to monthly collections.
  if (order.billingPolicy) order.billingPolicy.automaticInvoices = false;
}
