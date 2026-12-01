import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/app/components/network-pulse.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/app/network-pulse.css',import.meta.url),'utf8');
test('pulse uses equal member areas with bounded unchanged logos and separated company/contact text',()=>{
  assert.match(source,/className="pulseMemberPair"/);assert.match(source,/className="pulseMemberLogo"/);
  assert.match(source,/src=\{p.logoUrl\}/);assert.match(source,/className="pulseMemberCopy"/);
  assert.doesNotMatch(source,/pulseProfileButton| × /);
  assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/width:52px;height:52px/);assert.match(css,/object-fit:contain/);
  assert.match(css,/@container\(max-width:440px\)/);
});
test('pulse separates status/date from member identities and remains informational only',()=>{
  assert.match(source,/className="pulseEntryMeta"/);assert.match(source,/timeZone:'Europe\/Berlin'/);
  assert.match(source,/className="pulseEntryText"/);assert.doesNotMatch(source,/<a |onClick.*item/);
});
