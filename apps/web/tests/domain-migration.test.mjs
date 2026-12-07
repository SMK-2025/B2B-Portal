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
  assert.equal((code.match(/page_location:`\$\{location.origin\}\$\{path\}`/g)||[]).length,2);
  assert.match(code,/publicAnalyticsPath/);
  assert.match(code,/parseConsent/);
  assert.doesNotMatch(code,/location\.href|location\.search/);
});

test('existing session storage identity remains unchanged during domain migration',()=>{
  assert.match(source('src/app/lib/portal-api.ts'),/b2b-matching-session/);
});
