import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/app/'+p,import.meta.url),'utf8');
test('platform orange action shade has accessible white text contrast',()=>{
 const luminance=hex=>hex.match(/../g).map(c=>parseInt(c,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 assert.ok(1.05/(luminance('c64b00')+.05)>=4.5);
 const css=read('platform-palette.css');
 assert.match(css,/--platform-orange:#e65c00/);
 assert.match(css,/--platform-ink:#171717/);
 assert.match(read('layout.tsx'),/platform-palette.css/);
});
test('city login colors are orange and black; tenant colors still come from each network',()=>{
 assert.match(read('lib/city-brand.ts'),/primaryColor: "#c64b00"/);
 assert.match(read('lib/city-brand.ts'),/secondaryColor: "#171717"/);
 assert.match(read('components/network-shell.tsx'),/"--network-accent": access.primaryColor/);
 assert.match(read('components/network-auth-brand.tsx'),/"--auth-primary": brand.primaryColor/);
});
