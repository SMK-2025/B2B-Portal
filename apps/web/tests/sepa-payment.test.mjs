import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=name=>readFileSync(new URL('../src/app/'+name,import.meta.url),'utf8');

test('monthly option requires server availability and separate, explicit contractual acceptance',()=>{
 const fields=source('components/member-annual-registration-fields.tsx');
 assert.match(fields,/quote\.monthlySepa\?\.available && <fieldset/);
 assert.match(fields,/name="monthlyPaymentAccepted" required/);
 assert.match(fields,/name="acceptedSepaVersion"/);
 assert.match(fields,/name="acceptedSepaMonthlyGrossCents"/);
 assert.match(fields,/keine monatliche Kündigung/);
 assert.match(fields,/Gesamtbetrag ·/);
 assert.match(fields,/acceptedSepaCalendarStart/);
 assert.match(fields,/acceptedSepaGrossCents/);
 assert.match(fields,/calendar\.grossCents/);
 assert.doesNotMatch(fields,/zwölf monatliche Raten zu je|Monatsrechnungen werden über Stripe bereitgestellt/);
 assert.doesNotMatch(fields,/name="iban"|name="bankAccount"/i);
});
test('registration normalizes payment consent and never offers duplicate booking after a Stripe failure',()=>{
 const page=source('registrieren/page.tsx');
 assert.match(page,/monthlyPaymentAccepted:form\.get\("monthlyPaymentAccepted"\)==="on"/);
 assert.match(page,/pdfInvoiceAccepted:form\.get\("pdfInvoiceAccepted"\)==="on"/);
 assert.match(page,/acceptedSepaGrossCents:Number/);
 assert.match(page,/setStep\("submitted"\)/);
 assert.match(page,/url\.hostname!=="checkout.stripe.com"/);
 assert.match(page,/konto\?sepa=offen/);
});
test('account reports SEPA states and invoices separately from annual invoices',()=>{
 const account=source('components/member-billing-account.tsx');
 assert.match(account,/Mandat ausstehend/);
 assert.match(account,/Einzug in Bearbeitung/);
 assert.match(account,/Zahlungsstatus aktualisieren/);
 assert.match(account,/keine zusätzliche Jahresrechnung/);
 assert.match(source('components/account-settings-workspace.tsx'),/has\("sepa"\)\)setTab\("billing"\)/);
 assert.match(account,/CalendarInvoices/);
 assert.match(source('components/calendar-invoices.tsx'),/PDF herunterladen/);
 assert.match(source('components/calendar-invoices.tsx'),/collectionStatus/);
});
test('new payment terms are versioned without changing archived annual agreements',()=>{
 assert.match(source('agb/stand-2026-12-07-sepa/page.tsx'),/monthlySepa/);
 assert.doesNotMatch(source('agb/stand-2026-12-07-festpreis/page.tsx'),/monthlySepa/);
 assert.match(source('components/legal-privacy.tsx'),/vollständige IBAN wird nicht/);
 assert.match(source('agb/stand-2026-12-09-sepa-kalender/page.tsx'),/calendarSepa/);
 assert.match(source('components/legal-terms.tsx'),/zwei Kalendertage/);
});
