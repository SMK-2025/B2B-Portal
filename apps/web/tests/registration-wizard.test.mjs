import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=name=>readFileSync(new URL('../src/app/'+name,import.meta.url),'utf8');
test('step stations have no redundant visible counter and remain visible on mobile',()=>{
 const steps=source('components/registration-steps.tsx'),css=source('components/registration-steps.css');
 assert.doesNotMatch(steps,/<p>Schritt/);
 assert.match(steps,/aria-current=/);
 assert.match(css,/nav\.registrationSteps\{display:block!important/);
});
test('public registration preserves three core steps with verification before final booking',()=>{
 const publicForm=source('components/network-participation-request.tsx');
 assert.match(publicForm,/if\(step===1\)\{changeStep\(2\);return;\}/);
 assert.match(publicForm,/Schritt 3 weiter: Rechnungsdaten/);
 assert.match(publicForm,/cityNetworkSlugs:selectedCities/);
 assert.match(publicForm,/setFields\(old=>\(\{\.\.\.old,password:""\}\)\)/);
 assert.doesNotMatch(publicForm,/localStorage|sessionStorage/);
 const page=source('registrieren/page.tsx');
 assert.match(page,/step === "account" \|\| step === "verify" \? 2 : 3/);
 assert.match(page,/compact=\{cityNetwork\}/);
 assert.doesNotMatch(page,/VON 4|von 4|aria-valuemax=\{4\}/);
});
test('final booking keeps binding amount confirmation and editable city scope closed by default',()=>{
 const fields=source('components/member-annual-registration-fields.tsx');
 assert.match(fields,/<details><summary>Stadtauswahl ändern<\/summary>/);
 assert.match(fields,/name="acceptedMonthlyNetCents"/);
 assert.match(fields,/name="paymentObligationAccepted" required/);
 assert.match(fields,/selectionLoading/);
 assert.match(fields,/compact \|\| !hidePrice \|\| quote.contribution/);
 assert.match(fields,/Kostenpflichtiger Zeitraum:/);
 assert.match(fields,/Zahlungspflichtige Jahresmitgliedschaft buchen/);
});
