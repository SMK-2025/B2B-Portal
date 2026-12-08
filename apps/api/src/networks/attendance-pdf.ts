import {PDFDocument,rgb,type PDFFont,type PDFPage} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {BadRequestException} from "@nestjs/common";
type Row={memberName:string;organizationName:string;response:"registered"|"declined"|"pending";attendance:"present"|"absent"|"pending";companionCount:number;guestNames:string[]};
const responses={registered:"Zugesagt",declined:"Abgesagt",pending:"Keine Rückmeldung"},statuses={present:"Anwesend",absent:"Abwesend",pending:"Nicht geprüft"};
export function pdfAttendanceSelection<T extends Row>(rows:T[],input:Record<string,unknown>){
 const response=String(input.response||"all"),attendance=String(input.attendance||"all"),search=String(input.search||"").trim();
 if(!["all",...Object.keys(responses)].includes(response)||!["all",...Object.keys(statuses)].includes(attendance)||search.length>200)throw new BadRequestException("Ungültiger Teilnehmerfilter.");
 return {rows:rows.filter(r=>(response==="all"||r.response===response)&&(attendance==="all"||r.attendance===attendance)&&(!search||(r.memberName+" "+r.organizationName).toLocaleLowerCase("de").includes(search.toLocaleLowerCase("de")))),label:`Rückmeldung: ${response==="all"?"Alle":responses[response as keyof typeof responses]} | Anwesenheit: ${attendance==="all"?"Alle":statuses[attendance as keyof typeof statuses]}${search?" | Suche: "+search:""}`};
}
export async function attendancePdf(input:{networkName:string;title:string;startsAt?:string|null;location?:string;color?:string;filterLabel:string;rows:Row[]}){
 const doc=await PDFDocument.create();doc.registerFontkit(fontkit);doc.setTitle("Teilnehmerliste - "+input.title);doc.setCreator("unternehmer-netzwerke.de");
 const regular=await doc.embedFont(await readFile(join(__dirname,"../../assets/NotoSans-Regular.ttf")),{subset:true}),bold=await doc.embedFont(await readFile(join(__dirname,"../../assets/NotoSans-Bold.ttf")),{subset:true});
 const supported=new Set(regular.getCharacterSet());
 const clean=(s:string)=>{const v=String(s).normalize("NFC").replace(/[–—‑]/g,"-").replace(/[\u0000-\u001f]/g," ");if([...v].some(c=>!supported.has(c.codePointAt(0)!)))throw new BadRequestException("Ein Zeichen der Teilnehmerliste kann nicht in der PDF-Schrift dargestellt werden.");return v;};
 const wrap=(value:string,width:number,size=9,font:PDFFont=regular)=>{const lines:string[]=[];let line="";for(const word of clean(value).split(/\s+/)){if(!word)continue;const candidate=line?line+" "+word:word;if(font.widthOfTextAtSize(candidate,size)<=width){line=candidate;continue;}if(line)lines.push(line);line="";for(const c of word){if(line&&font.widthOfTextAtSize(line+c,size)>width){lines.push(line);line="";}line+=c;}}if(line||!lines.length)lines.push(line);return lines;};
 const ink=rgb(.08,.14,.21),muted=rgb(.35,.41,.48),rule=rgb(.86,.89,.92),bg=rgb(.95,.96,.98);
 const hex=/^#[0-9a-f]{6}$/i.test(input.color||"")?input.color!:"#5667dc",accent=rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255);
 const widths=[128,150,90,95,60,249],margin=34,total=772,bottom=45;
 let page!:PDFPage,y=0;
 const text=(s:string,x:number,at:number,size=9,strong=false)=>page.drawText(clean(s),{x,y:at,size,font:strong?bold:regular,color:ink});
 const lines=(s:string,size=10,strong=false)=>{for(const l of wrap(s,total,size,strong?bold:regular)){text(l,margin,y,size,strong);y-=size+4;}};
 const tableHeader=()=>{page.drawRectangle({x:margin,y:y-26,width:total,height:26,color:bg});let x=margin;["Mitglied","Unternehmen","Rückmeldung","Anwesenheit","Personen","Gäste / Begleitung"].forEach((s,i)=>{text(s,x+7,y-16,8,true);x+=widths[i];});y-=26;};
 const newPage=(first:boolean)=>{page=doc.addPage([841.89,595.28]);y=550;page.drawRectangle({x:margin,y:566,width:total,height:3,color:accent});lines(input.networkName,9);y-=5;lines(first?"Teilnehmerliste":"Teilnehmerliste - Fortsetzung",18,true);lines(input.title,11,true);if(first){if(input.startsAt)lines("Termin: "+new Date(input.startsAt).toLocaleString("de-DE",{timeZone:"Europe/Berlin"}),9);if(input.location)lines("Ort: "+input.location,9);lines(input.filterLabel,9);y-=5;const companions=input.rows.reduce((n,r)=>n+r.companionCount,0),guests=input.rows.reduce((n,r)=>n+r.guestNames.length,0);lines(`${input.rows.length} Mitglieder | ${companions} Begleitpersonen | ${guests} Gäste | ${input.rows.length+companions+guests} Personen insgesamt`,10,true);lines("Personenzahlen gemäß Listenangaben. Zusagen sind keine Anwesenheitsbestätigung.",8);y-=8;}else y-=7;tableHeader();};
 newPage(true);
 for(const r of input.rows){const values=[r.memberName,r.organizationName,responses[r.response],statuses[r.attendance],String(1+r.companionCount+r.guestNames.length),[r.companionCount?`${r.companionCount} Begleitperson(en)`:"",r.guestNames.join(", ")].filter(Boolean).join("; ")||"-"];
  const cells=values.map((v,i)=>wrap(v,widths[i]-14));let offset=0,max=Math.max(...cells.map(c=>c.length));
  while(offset<max){let available=Math.floor((y-bottom-12)/12);if(available<1||(offset===0&&max<=30&&available<max)){newPage(false);available=Math.floor((y-bottom-12)/12);}const count=Math.min(max-offset,available),height=count*12+12;let x=margin;
   cells.forEach((cell,i)=>{for(let j=0;j<count;j++){const v=cell[offset+j]||(offset>0&&i===0?wrap("Fortsetzung: "+r.memberName,widths[0]-14)[j]:"");if(v)text(v,x+7,y-15-j*12,9);}x+=widths[i];});page.drawLine({start:{x:margin,y:y-height},end:{x:margin+total,y:y-height},thickness:.5,color:rule});y-=height;offset+=count;if(offset<max)newPage(false);
  }
 }
 if(!input.rows.length)lines("Keine Teilnehmer für diese Auswahl.",10);
 const pages=doc.getPages();pages.forEach((p,i)=>{p.drawText(`Seite ${i+1} / ${pages.length}`,{x:margin,y:22,size:8,font:regular,color:muted});p.drawText("unternehmer-netzwerke.de | Teilnehmerliste",{x:margin+460,y:22,size:8,font:regular,color:muted});});
 return doc.save();
}
