// Read-only production checks: no credentials, logins, emails or payment writes.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const origin=process.env.PORTAL_ORIGIN||'https://unternehmer-netzwerke.de';
const api=process.env.PORTAL_API_ORIGIN||'https://portalapi-production-c9ea.up.railway.app';
const catalog=JSON.parse(await readFile(new URL('../apps/api/src/networks/city-networks.json',import.meta.url),'utf8'));
const full=process.argv.includes('--full');
const route=c=>c.key==='koeln'?'/Koeln':c.key==='leverkusen'?'/Leverkusen':`/${c.key}`;
const slug=c=>`unternehmernetzwerk${c.key.replaceAll('-','')}`;
async function get(url){const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(25000)});assert.equal(response.status,200,`${url}: HTTP ${response.status}`);return response;}
const errors=[];
async function check(name,run){try{await run();console.log(`PASS ${name}`);}catch(e){errors.push(name+': '+e.message);console.error(`FAIL ${name}: ${e.message}`);}}
await check('API readiness',async()=>{const data=await(await get(api+'/health')).json();assert.ok(data.status==='ok'||data.ok===true||data.status==='ready','API not ready');});
await check('Active city catalog',async()=>{const active=await(await get(api+'/api/networks/cities/public')).json();assert.ok(Array.isArray(active));assert.equal(active.length,catalog.length);assert.deepEqual(new Set(active.map(c=>c.slug)),new Set(catalog.map(slug)));});
let sitemap='';
await check('Sitemap',async()=>{sitemap=await(await get(origin+'/sitemap.xml')).text();for(const city of catalog)assert.ok(sitemap.includes(origin+route(city)),`missing ${city.key}`);assert.ok(!/\/portal\/|\/entwurf/.test(sitemap));});
await check('AI discovery',async()=>{const txt=await(await get(origin+'/llms.txt')).text();for(const city of catalog)assert.ok(txt.includes(origin+route(city)),`missing ${city.key}`);});
await check('Homepage',async()=>{const html=await(await get(origin+'/')).text();assert.match(html,/<h1(?:\s|>)/);assert.ok(html.includes('unternehmer-netzwerke.de'));});
for(const path of ['/anmelden','/registrieren'])await check('Access protection '+path,async()=>{const response=await get(origin+path);const html=await response.text();assert.ok(response.headers.get('x-robots-tag')?.includes('noindex')||/<meta[^>]+name="robots"[^>]+content="[^"]*noindex/.test(html),'missing noindex');});
const chosen=full?catalog:[catalog[0],catalog[3],catalog[50],catalog.at(-1)];
const titles=new Set();
for(let i=0;i<chosen.length;i+=3)await Promise.all(chosen.slice(i,i+3).map(city=>check('City '+city.key,async()=>{
 const path=route(city),html=await(await get(origin+path)).text();
 assert.equal((html.match(/<h1(?:\s|>)/g)||[]).length,1,'expected one H1');
 assert.ok(html.includes(`rel="canonical" href="${origin}${path}"`),'incorrect canonical');
 const title=html.match(/<title>(.*?)<\/title>/s)?.[1];assert.ok(title?.includes(city.city),'city title');assert.ok(!titles.has(title),'duplicate title');titles.add(title);
 assert.ok(html.includes(`registrieren?network=${slug(city)}`),'registration context');
 assert.ok(html.includes(`anmelden?network=${slug(city)}`),'login context');
 const structured=[...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)];assert.ok(structured.length,'structured data missing');for(const m of structured)JSON.parse(m[1]);
})));
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log(`Portal healthy: ${catalog.length} active cities, ${chosen.length} landing pages checked. No state was changed.`);
