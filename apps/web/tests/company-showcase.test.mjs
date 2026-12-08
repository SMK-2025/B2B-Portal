import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('company band is directly below the public homepage hero, not inside city pages or previews',()=>{
 const s=read('../src/app/components/city-marketing.tsx');assert.match(s,/<Hero city=\{city\} prefix=\{prefix\} \/>\s*\{!city&&!preview&&<CompanyShowcase\/>\}/);
});
test('business band does not read or render personal identity and uses only the bounded public DTO',()=>{
 const s=read('../src/app/components/company-showcase.tsx');assert.doesNotMatch(s,/firstName|lastName|contactName|contactPhoto|email|phone|membership|networkId/);assert.match(s,/credentials:'omit'/);assert.match(s,/rel="noopener noreferrer"/);assert.match(s,/loading="lazy"/);assert.match(s,/setCompanies\(\[\]\)/);
});
test('continuous loop pauses for keyboard and hover, and respects reduced motion',()=>{
 const s=read('../src/app/components/company-showcase.tsx'),css=read('../src/app/components/company-showcase.css');assert.match(s,/aria-hidden="true"/);assert.match(s,/tabIndex=\{duplicate\?-1:undefined\}/);assert.match(css,/linear infinite/);assert.match(css,/:focus-within/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/animation-play-state:paused/);assert.match(css,/object-fit:contain/);
});
test('network invitation is centered, has no pause button, and shows logos without duplicate visible names',()=>{
 const s=read('../src/app/components/company-showcase.tsx'),css=read('../src/app/components/company-showcase.css');assert.match(s,/Unternehmen kennenlernen\.<br\/><em>Neue Verbindungen schaffen\.<\/em>/);assert.match(s,/Diese Unternehmen sind bereits Teil unserer Netzwerke\. Werden Sie eines davon\./);assert.doesNotMatch(s,/<button|Laufband pausieren/);assert.match(css,/companyShowcaseHeading\{[^}]*text-align:center/);assert.doesNotMatch(css,/companyShowcaseHeading h2\{[^}]*(font-size|font-weight|line-height|letter-spacing)/);assert.match(s,/company.logoPath\?<img/);assert.match(s,/title=\{company.name\}/);assert.match(css,/min-width:100vw/);
});
