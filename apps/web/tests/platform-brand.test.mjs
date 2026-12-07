import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {platformBrandText} from '../src/app/lib/platform-brand.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('new platform identity only changes display copy, not existing URLs and addresses',()=>{
 assert.equal(platformBrandText('B2B Matching https://b2b-matching.de/anmelden service@b2b-matching.de'),'unternehmer-netzwerke.de https://b2b-matching.de/anmelden service@b2b-matching.de');
 assert.match(read('src/app/layout.tsx'),/https:\/\/b2b-matching\.de/);
 assert.match(read('src/app/components/marketing-analytics.tsx'),/event:"b2b_page_view"/);
 assert.match(read('src/app/components/network-exchange-workspace.tsx'),/B2B Matching/);
 assert.match(read('src/app/agb/stand-2026-11-03/page.tsx'),/B2B-Matching/);
});
test('outlined wordmark and shared marketing logo carry the new name',()=>{
 assert.match(read('public/images/unternehmer-netzwerke-logo.svg'),/<title>unternehmer-netzwerke.de<\/title>/);
 assert.doesNotMatch(read('public/images/unternehmer-netzwerke-logo.svg'),/<text\b/);
 assert.match(read('public/images/unternehmer-netzwerke-logo.svg'),/#536bdb/i);
 assert.doesNotMatch(read('public/images/unternehmer-netzwerke-logo.svg'),/#e65c00/i);
 assert.match(read('src/app/components/marketing-logo.tsx'),/unternehmer-netzwerke-480.webp/);
 assert.match(read('src/app/components/network-text-editor.tsx'),/platformBrandText\(rawValue\)/);
});
