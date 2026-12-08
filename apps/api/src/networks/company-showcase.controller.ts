import {Controller,Get,Header,Inject,NotFoundException,Param,Res,ServiceUnavailableException} from '@nestjs/common';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {PortalStore} from '../core/portal.store';
import {registeredCompanyShowcase} from './company-showcase';
import {decodePublicImage} from './homepage-media';
@Controller('public/companies')
export class CompanyShowcaseController{
 private logos=new Map<string,{sourceHash:string;bytes:Buffer}>();
 constructor(@Inject(PortalStore) private readonly store:PortalStore){}
 private rows(){
  if(process.env.PUBLIC_COMPANY_SHOWCASE_ENABLED!=='true')throw new NotFoundException();
  if(!this.store.homepageReadsSafe())throw new ServiceUnavailableException('Unternehmensanzeige vorübergehend nicht verfügbar.');
  return registeredCompanyShowcase(this.store);
 }
 @Get() @Header('Cache-Control','no-store')
 list(){return {companies:this.rows().map(({key,name,websiteUrl,logoSource})=>({key,name,websiteUrl,logoPath:logoSource?`/api/public/companies/${key}/logo`:null}))};}
 @Get(':key/logo')
 async logo(@Param('key') key:string,@Res() response:any){
  if(!/^[a-f0-9]{32}$/.test(key))throw new NotFoundException();
  const row=this.rows().find(c=>c.key===key);if(!row?.logoSource)throw new NotFoundException();
  const sourceHash=createHash('sha256').update(row.logoSource).digest('hex');
  let cached=this.logos.get(key);
  if(cached?.sourceHash!==sourceHash){
   const decoded=decodePublicImage(row.logoSource);if(!decoded)throw new NotFoundException();
   let bytes:Buffer;try{bytes=await sharp(decoded.bytes,{limitInputPixels:16_000_000}).rotate().resize({width:320,height:128,fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer();}catch{throw new NotFoundException();}
   if(this.logos.size>=256)this.logos.delete(this.logos.keys().next().value!);
   cached={sourceHash,bytes};this.logos.set(key,cached);
  }
  response.setHeader('Cache-Control','no-store');response.setHeader('Content-Type','image/webp');response.setHeader('X-Content-Type-Options','nosniff');return response.send(cached.bytes);
 }
}
