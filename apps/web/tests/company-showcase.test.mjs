import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('company band is directly below the public homepage hero, not inside city pages or previews',()=>{
 const s=read('../src/app/components/city-marketing.tsx');assert.match(s,/<Hero city=\{city\} prefix=\{prefix\} \/>\s*\{!city&&!preview&&<CompanyShowcase\/>\}/);
});
test('business band does not read or render personal identity and uses only the bounded public DTO',()=>{
 const s=read('../src/app/components/company-showcase.tsx');assert.doesNotMatch(s,/firstName|lastName|contactName|contactPhoto|email|phone|membership|networkId/);assert.match(s,/credentials:'omit'/);assert.match(s,/rel="noopener noreferrer"/);assert.match(s,/loading="lazy"/);assert.match(s,/setCompanies\(\[\]\)/);
});
test('continuous loop pauses for keyboard, hover and explicit control, and respects reduced motion',()=>{
 const s=read('../src/app/components/company-showcase.tsx'),css=read('../src/app/components/company-showcase.css');assert.match(s,/aria-hidden="true"/);assert.match(s,/tabIndex=\{duplicate\?-1:undefined\}/);assert.match(css,/linear infinite/);assert.match(css,/:focus-within/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/animation-play-state:paused/);assert.match(css,/object-fit:contain/);
});
