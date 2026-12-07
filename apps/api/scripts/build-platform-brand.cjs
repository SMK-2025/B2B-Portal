/* Reproducible, outlined Inter wordmark. No external fonts or image services. */
const fs = require('node:fs');
const path = require('node:path');
const fontkit = require('@pdf-lib/fontkit');
const sharp = require('sharp');
const root = path.resolve(__dirname, '../../..');
const publicDir = path.join(root, 'apps/web/public');
const font = fontkit.create(fs.readFileSync(path.join(publicDir, 'fonts/inter/InterVariable.woff2')));
const navy = '#17263C', accent = '#536BDB';
const symbol = `<g fill="none" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"><path stroke="${accent}" d="M53 29 L72 9 Q78 3 87 5 Q101 8 101 23 Q101 37 85 43 Q101 48 101 62 Q101 78 86 81 Q77 83 71 76 L47 51"/><path stroke="${navy}" d="M53 57 L32 77 Q26 83 17 81 Q3 78 3 63 Q3 49 19 43 Q3 38 3 24 Q3 8 18 5 Q27 3 33 10 L57 35"/></g>`;
let letters = '';
let right = 0;
for (const [label, baseline, runs] of [
  ['unternehmer-',47,[['unternehmer',navy,true],['-',navy,false]]],
  ['netzwerke.de',89,[['netzwerke',navy,false],['.de',accent,false]]],
]) {
  let x=132;
  letters+=`<g data-brand-line="${label}">`;
  for (const [text,color,strong] of runs) {
    const run=font.layout(text), scale=40/font.unitsPerEm;
    for(let i=0;i<run.glyphs.length;i++) {
      const p=run.positions[i];
      letters+=`<path transform="translate(${x+p.xOffset*scale} ${baseline-p.yOffset*scale}) scale(${scale} ${-scale})" d="${run.glyphs[i].path.toSVG()}" fill="${color}"${strong?` stroke="${color}" stroke-width="90" stroke-linejoin="round"`:''}/>`;
      x+=p.xAdvance*scale;
    }
  }
  letters+='</g>';
  right=Math.max(right,x);
}
// Keep the canvas fixed so reducing the type never enlarges the butterfly.
const width=Math.max(431,Math.ceil(right+4));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="108" viewBox="0 0 ${width} 108"><title>unternehmer-netzwerke.de</title><g transform="translate(7 13) scale(.93)">${symbol}</g>${letters}</svg>`;
const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="-12 -21 128 128"><title>Unternehmer-Netzwerke</title>${symbol}</svg>`;
async function main() {
  fs.writeFileSync(path.join(publicDir,'images/unternehmer-netzwerke-logo.svg'),svg);
  fs.writeFileSync(path.join(publicDir,'icons/unternehmer-netzwerke-symbol.svg'),icon);
  const image = sharp(Buffer.from(svg));
  await image.clone().resize({width:1600}).png().toFile(path.join(publicDir,'images/unternehmer-netzwerke-logo.png'));
  for (const width of [480,960]) await image.clone().resize({width}).webp({quality:95}).toFile(path.join(publicDir,`images/optimized/unternehmer-netzwerke-${width}.webp`));
  // Compatibility URLs can be saved in existing network settings. Keep them functional.
  for (const name of ['b2b-matching-logo-full.png','b2b-matching-logo-brand.png']) await image.clone().resize({width:1600}).png().toFile(path.join(publicDir,'images',name));
  fs.writeFileSync(path.join(publicDir,'images/b2b-matching-logo.svg'),svg);
  for (const width of [480,960]) await image.clone().resize({width}).webp({quality:95}).toFile(path.join(publicDir,`images/optimized/brand-${width}.webp`));
  fs.writeFileSync(path.join(publicDir,'icons/b2b-matching-symbol.svg'),icon);
  const mark=sharp(Buffer.from(icon));
  await mark.clone().resize(512,512).png().toFile(path.join(publicDir,'icons/b2b-matching-symbol-brand.png'));
  for(const [name,size] of [['pwa-192.png',192],['pwa-512.png',512],['apple-touch-icon-180.png',180]]) await mark.clone().resize(size,size).flatten({background:'#ffffff'}).removeAlpha().png().toFile(path.join(publicDir,'icons',name));
  await sharp({create:{width:512,height:512,channels:4,background:'#ffffff'}}).composite([{input:await mark.clone().resize(340,340).png().toBuffer(),gravity:'centre'}]).removeAlpha().png().toFile(path.join(publicDir,'icons/pwa-maskable-512.png'));
  await image.clone().resize({width:1200}).png().toFile(path.join(root,'apps/api/assets/unternehmer-netzwerke-logo.png'));
  console.log('Built outlined wordmark, compatibility assets and app icons.');
}
main().catch(e=>{console.error(e.message);process.exit(1)});
