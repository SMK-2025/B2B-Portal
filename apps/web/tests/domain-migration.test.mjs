import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');

test('public metadata, schema, sitemap and AI index point to the new domain',()=>{
  for(const path of ['src/app/layout.tsx','src/app/robots.ts','src/app/sitemap.ts','src/app/components/city-landing.tsx','src/app/components/network-solution-page.tsx','src/app/components/published-marketing.tsx','src/app/llms.txt/route.ts']){
    const code=source(path);
    assert.ok(code.includes('https://unternehmer-netzwerke.de'),path);
    assert.ok(!code.includes('https://b2b-matching.de'),path);
  }
});

test('analytics report the actual origin without queries or changing consent gates',()=>{
  const code=source('src/app/components/marketing-analytics.tsx');
  // Page view, membership entry and the new allowlisted public interaction emitter.
  assert.equal((code.match(/page_location:`\$\{location.origin\}\$\{path\}`/g)||[]).length,3);
  assert.match(code,/publicAnalyticsPath/);
  assert.match(code,/parseConsent/);
  assert.doesNotMatch(code,/location\.href|location\.search/);
});

test('existing session storage identity remains unchanged during domain migration',()=>{
  assert.match(source('src/app/lib/portal-api.ts'),/b2b-matching-session/);
});

test('current contact pages use the verified mailbox without rewriting legal archives',()=>{
  assert.match(source('src/app/impressum/page.tsx'),/service@unternehmer-netzwerke\.de/);
  for(const path of ['src/app/agb/page.tsx','src/app/datenschutz/unternehmen/page.tsx'])assert.match(source(path),/migratedContact/);
  for(const path of ['src/app/agb/stand-2026-12-07-festpreis/page.tsx','src/app/datenschutz/unternehmen/stand-2026-12-07/page.tsx'])assert.doesNotMatch(source(path),/migratedContact/);
});
