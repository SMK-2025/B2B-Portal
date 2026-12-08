import {decodePublicImage} from './homepage-media';

/** Only simple, self-contained vector shapes are accepted; the controller serves WebP, never SVG. */
export function decodeCompanyLogo(input:unknown):{bytes:Buffer;type:string}|null {
 const raster=decodePublicImage(input);if(raster)return raster;
 if(typeof input!=='string'||input.length>2_000_000)return null;
 const match=/^data:image\/svg\+xml;base64,([A-Za-z0-9+/]+={0,2})$/.exec(input);if(!match)return null;
 const bytes=Buffer.from(match[1],'base64');if(bytes.length>1_500_000||bytes.toString('base64')!==match[1])return null;
 const xml=bytes.toString('utf8').replace(/^\uFEFF/,'').replace(/^\s*<\?xml\s+version=["']1\.0["'](?:\s+encoding=["']UTF-8["'])?\s*\?>/i,'').trim();
 // No entities, DTDs, instructions, links, CSS, fonts, embedded images or executable elements.
 if(/[&\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(xml)||xml.includes('<!')||xml.includes('<?'))return null;
 const tags=new Set(['svg','g','path','rect','circle','ellipse','line','polyline','polygon']);
 const attrs=new Set(['xmlns','version','viewBox','width','height','x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','d','points','fill','stroke','stroke-width','fill-rule','clip-rule','stroke-linecap','stroke-linejoin','stroke-miterlimit','opacity','fill-opacity','stroke-opacity','transform','id','data-name','preserveAspectRatio']);
 const stack:string[]=[];let cursor=0,count=0,root=false;
 const token=/<(\/)?([A-Za-z][A-Za-z0-9-]*)([^<>]*?)(\/?)>/g;let tag:RegExpExecArray|null;
 while((tag=token.exec(xml))){
  if(xml.slice(cursor,tag.index).trim()||!tags.has(tag[2])||++count>20_000)return null;
  cursor=token.lastIndex;
  if(tag[1]){if(tag[3].trim()||tag[4]||stack.pop()!==tag[2])return null;continue;}
  if(!root){if(tag[2]!=='svg')return null;root=true;}else if(!stack.length||tag[2]==='svg')return null;
  const attributes=tag[3];let end=0;const seen=new Set<string>();const attribute=/\s+([A-Za-z][A-Za-z0-9-]*)\s*=\s*(["'])(.*?)\2/g;let a:RegExpExecArray|null;
  while((a=attribute.exec(attributes))){
   if(attributes.slice(end,a.index).trim()||!attrs.has(a[1])||seen.has(a[1]))return null;
   seen.add(a[1]);end=attribute.lastIndex;
   if(a[1]==='xmlns'){if(a[3]!=='http://www.w3.org/2000/svg')return null;}
   else if(!/^[A-Za-z0-9\s_.,#%()+\-]*$/.test(a[3])||/url\s*\(/i.test(a[3]))return null;
  }
  if(attributes.slice(end).trim())return null;
  if(!tag[4])stack.push(tag[2]);
 }
 if(!root||stack.length||xml.slice(cursor).trim())return null;
 return {bytes:Buffer.from(xml),type:'image/svg+xml'};
}
