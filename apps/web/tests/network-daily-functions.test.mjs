import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const source=read('../src/app/components/network-daily-functions.tsx');
test('homepage functions follow city discovery, every city shares the same feature component',()=>{
 const page=read('../src/app/components/city-marketing.tsx');
 assert.match(page,/<Directory prefix=\{prefix\} \/>\}\s*\{!city && <NetworkDailyFunctions prefix=\{prefix\} \/>\}/);
 assert.match(page,/city && <NetworkDailyFunctions city=\{city.city\} prefix=\{prefix\} \/>/);
});
test('promotes actual everyday functions without implying access to closed or unbooked networks',()=>{
 for(const copy of ['Unternehmensseite','Mitglieder-Chat','Videocalls & Bildschirm teilen','Kontakte empfehlen','Angebote & Gesuche','Veranstaltungen organisieren','Schwarzen Brett','Netzwerk-Puls'])assert.ok(source.includes(copy),copy);
 assert.match(source,/freigeschalteten Netzwerken/);assert.match(source,/geschlossene Netzwerke bleiben zugangsbeschränkt/);
 assert.match(source,/city\?'#mitgliedschaft':'#netzwerke'/);
 assert.doesNotMatch(source,/fetch\(|localStorage|sessionStorage|setInterval|apiFetch|<img/);
});
test('accessible exploratory tabs are keyboard operable and labelled as illustrative, not real members',()=>{
 for(const term of ['useId','role="tablist"','role="tabpanel"','aria-controls','aria-selected','ArrowDown','ArrowUp','Home','End','hidden={selected!==index}','keine echten Mitgliederdaten'])assert.ok(source.includes(term),term);
 const css=read('../src/app/components/network-daily-functions.css');
 assert.match(css,/\.ndf-panel\[hidden\]\{display:none\}/);assert.match(css,/prefers-reduced-motion/);assert.match(css,/focus-visible/);assert.match(css,/max-width:420px/);
});
