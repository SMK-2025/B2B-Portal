import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('operator overview distinguishes unpaid mandates, current installments and full payment without exposing bank data',()=>{
 const s=read('src/app/components/admin-payment-overview.tsx');
 for(const text of ['SEPA noch offen','Vollständig bezahlt','Bisher fällige Beiträge bezahlt','ungesendeten Formulareingaben','Rest der Laufzeit'])assert.ok(s.includes(text));
 assert.doesNotMatch(s,/IBAN|customerId|paymentMethodId|mandateReference/);
 const users=read('src/app/components/admin-network-users.tsx');assert.ok(users.includes('/payments/operator/networks/'));assert.ok(users.includes("p.plan==='sepa_monthly'"));
});
test('CSP protects scripts, objects, forms and framing without disabling own API, video or consent-gated analytics',()=>{
 const s=read('next.config.ts');for(const text of ['Content-Security-Policy',"object-src 'none'","frame-ancestors 'none'",'connect-src',"form-action 'self'",'googletagmanager.com','wss:','NEXT_PUBLIC_API_URL'])assert.ok(s.includes(text));
});
