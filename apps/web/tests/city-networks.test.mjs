import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const cities=JSON.parse(readFileSync(new URL('../../api/src/networks/city-networks.json',import.meta.url),'utf8'));
test('80 unique city routes and network identifiers; preserve Cologne and Leverkusen',()=>{
  assert.equal(cities.length,80);
  assert.equal(new Set(cities.map(c=>c.key)).size,80);
  assert.equal(new Set(cities.map(c=>c.key.replaceAll('-',''))).size,80);
  for(const c of cities){assert.match(c.key,/^[a-z]+(?:-[a-z]+)*$/);assert.ok(c.region);assert.ok(c.city);}
  assert.equal(cities.find(c=>c.city==='Köln').key,'koeln');
  assert.equal(cities.find(c=>c.city==='Leverkusen').key,'leverkusen');
});

test('new cities extend the original catalog and every city uses a direct independent route',()=>{
  assert.deepEqual(cities.slice(50).map(c=>c.key),[
    'solingen','herne','heidelberg','paderborn','neuss','regensburg','ingolstadt','pforzheim','wuerzburg','offenbach-am-main',
    'heilbronn','fuerth','goettingen','ulm','wolfsburg','reutlingen','bremerhaven','bottrop','erlangen','recklinghausen',
    'remscheid','koblenz','bergisch-gladbach','jena','trier','salzgitter','siegen','moers','kaiserslautern','guetersloh',
  ]);
  assert.equal(cities.filter(c=>c.key==='oldenburg').length,1);
  const sitemap=readFileSync(new URL('../src/app/sitemap.ts',import.meta.url),'utf8');
  assert.match(sitemap,/export const dynamic = "force-dynamic"/);
  assert.match(sitemap,/await activeCityNetworks\(\)/);
});
