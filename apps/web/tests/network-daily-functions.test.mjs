import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const source=read('../src/app/components/network-daily-functions.tsx');
test('homepage functions follow city discovery, every city shares the same feature component',()=>{
 const page=read('../src/app/components/city-marketing.tsx');
 assert.match(page,/<Directory prefix=\{prefix\} \/>\}\s*\{!city && <NetworkDailyFunctions prefix=\{prefix\} \/>\}/);
 assert.match(page,/city && <NetworkDailyFunctions city=\{city.city\} prefix=\{prefix\} \/>/);
 const landing=page.slice(page.indexOf('export function CityMarketing'));
 assert.doesNotMatch(landing,/<Explorer \/>|features\.slice\(0, 3\)|Vom eigenen Auftritt/);
});
test('compact overview contains eight distinct tools, without repetitive illustrative journeys',()=>{
 for(const copy of ['Unternehmensseite','Mitgliedersuche','Mitglieder-Chat','Videocalls & Bildschirmfreigabe','Empfehlungen','Angebote & Gesuche','Veranstaltungen & Online-Meetings','Schwarzes Brett & Netzwerk-Puls'])assert.ok(source.includes(copy),copy);
 assert.doesNotMatch(source,/journeys|ndf-experience|tabpanel|tablist|Beispielansicht|Person\(|useState|Ein Kontakt ist erst der Anfang|Machen Sie mehr daraus/);
 assert.equal((source.match(/^  \['/gm)||[]).length,8);
 assert.match(source,/Kontakte finden, direkt austauschen und gemeinsam weiterkommen – alles in einem Portal\./);assert.doesNotMatch(source,/<footer|Stadtnetzwerk auswählen|Funktionen im Detail|Ihre nächste Geschäftsbeziehung|Sorgen Sie dafür|ndf-invitation|ndf-feature-label/);
 const descriptions=[...source.matchAll(/^  \['[^']+','[^']+','([^']+)'\]/gm)].map(m=>m[1]);
 assert.equal(descriptions.length,8);for(const text of descriptions)assert.ok(text.length<=90,'Each explanation stays concise');assert.match(source,/<p>\{text\}<\/p>/);
 assert.doesNotMatch(source,/fetch\(|localStorage|sessionStorage|setInterval|apiFetch|<img/);
});
test('semantic list, heading and responsive tiles preserve readable scoped content',()=>{
 assert.match(source,/<ul className="ndf-functions">/);assert.match(source,/<h3>\{title\}<\/h3>/);assert.match(source,/aria-labelledby/);assert.match(source,/Ohne Umwege/);
 const css=read('../src/app/components/network-daily-functions.css');
 assert.match(css,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);assert.match(css,/max-width:600px/);assert.match(css,/grid-template-columns:minmax\(0,1fr\)/);assert.match(css,/focus-visible/);assert.match(css,/prefers-reduced-motion/);assert.match(css,/ndf-function:hover/);assert.match(css,/--ndf-offset:32px/);
});
