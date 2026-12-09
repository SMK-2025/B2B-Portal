import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/app/components/'+p,import.meta.url),'utf8');

test('existing-account expansion confirms the server quote, records a retry key and hands off only to Stripe checkout',()=>{
 const s=read('city-membership-expansion.tsx');
 for(const path of ['/payments/city-membership/sources','/payments/city-membership/options','/payments/city-membership/quote'])assert.ok(s.includes(path));
 assert.match(s,/body:\{sourceMembershipId:sourceId,additionalCitySlugs:selected\}/);
 assert.ok(s.includes('Mit der Neubuchung beginnt für das gesamte Stadtnetzwerk-Paket eine neue Laufzeit von zwölf Monaten'));
 assert.ok(s.includes('keine Zahlung ausgelöst'));
 assert.ok(s.includes('quote.creditGrossCents'));assert.ok(s.includes('quote.remainingGrossCents'));
 assert.doesNotMatch(s,/payment_intents|acceptedMonthlyNetCents/);
 assert.ok(s.includes('/payments/city-membership/book'));assert.ok(s.includes('acceptedQuoteHash:quote.quoteHash'));assert.ok(s.includes('requestKey:requestKey.current'));
 assert.ok(s.includes('target.hostname!=="checkout.stripe.com"'));assert.ok(s.includes('newCommonTermAccepted:'));assert.ok(s.includes('Jetzt kostenpflichtig buchen'));
});
test('included and blocked cities cannot be selected as new paid access',()=>{
 const s=read('city-membership-expansion.tsx');
 assert.ok(s.includes('disabled={c.status!=="available"}'));
 assert.ok(s.includes('Bereits ohne Zusatzbeitrag enthalten'));
 assert.ok(s.includes('Zugangssperren bleiben auch bei bundesweiter Mitgliedschaft bestehen'));
 const account=read('account-settings-workspace.tsx');
 assert.match(account,/!access\?\.readOnly&&access\?\.role!=="platform_admin"/);
});
test('the draft uses the existing account design with narrow-screen stacking and bounded city lists',()=>{
 const css=read('city-membership-expansion.css');
 assert.match(css,/@media\(max-width:600px\)/);assert.match(css,/grid-template-columns:1fr/);
 assert.match(css,/max-height:300px;overflow:auto/);assert.match(css,/min-height:48px/);
 assert.match(css,/minmax\(0,1fr\)/);assert.match(css,/overflow-wrap:anywhere/);
});
test('expansion uses three guided steps without removing billing fields from the submitted form',()=>{
 const s=read('city-membership-expansion.tsx');
 assert.ok(s.includes('["Städte wählen","Rechnungsdaten","Prüfen & buchen"]'));
 assert.ok(s.includes('hidden={step!==2}'));assert.ok(s.includes('hidden={step!==3}'));
 assert.ok(s.includes('field.reportValidity()'));assert.ok(s.includes('required={step===3}'));
 assert.ok(s.includes('if(step!==3){e.preventDefault();return;}'));
 assert.doesNotMatch(s,/Vereinsmitgliedschaften bleiben unverändert\./);
 const account=read('account-settings-workspace.tsx');
 assert.ok(account.includes('Aktuelle Mitgliedschaften'));assert.ok(account.includes('Netzwerk-Erweiterungen'));
 assert.ok(account.includes('hidden={billingTab!=="current"}'));assert.ok(account.includes('hidden={billingTab!=="expansion"}'));
});
