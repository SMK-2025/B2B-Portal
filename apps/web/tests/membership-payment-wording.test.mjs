import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=name=>readFileSync(new URL('../src/app/components/'+name,import.meta.url),'utf8');
test('active payment interfaces describe membership contributions, not installments',()=>{
 for(const name of ['network-participation-request.tsx','member-annual-registration-fields.tsx','member-billing-account.tsx']){
  const text=source(name);
  assert.doesNotMatch(text,/\b(?:Raten|Monatsraten|Monatsrate|SEPA-Raten)\b/i);
 }
 assert.match(source('network-participation-request.tsx'),/Mitgliedsbeiträge bequem monatlich per SEPA-Lastschriftmandat/);
 assert.match(source('network-participation-request.tsx'),/erste und letzte Kalendermonat werden anteilig/);
 assert.match(source('member-billing-account.tsx'),/Alle Mitgliedsbeiträge bezahlt/);
});
test('current calendar agreement uses contributions while historical agreement wording is retained',()=>{
 const text=source('legal-terms.tsx');
 assert.match(text,/calendarSepa\?"Es gelten zwölf Monate Laufzeit[^"]*Mitgliedsbeiträge[^"]*SEPA-Lastschriftmandat/);
 assert.match(text,/monthlySepa\?"Es gelten zwölf Monate Laufzeit[^"]*monatliche SEPA-Raten/);
});
