import {createHash} from 'node:crypto';
import {isIP} from 'node:net';
import type {PortalStore} from '../core/portal.store';
export function companyWebsite(value:unknown):string|null{
 try{const u=new URL(String(value));if(!['http:','https:'].includes(u.protocol)||u.username||u.password||isIP(u.hostname)||!u.hostname.includes('.')||/\.(?:local|localhost|internal)$/i.test(u.hostname)||[...u.searchParams.keys()].some(k=>/token|secret|password|invite|session/i.test(k)))return null;u.hash='';return u.href;}catch{return null;}
}
/** Operator-authorized business showcase. This never changes member consent or reveals network membership. */
export function registeredCompanyShowcase(store:PortalStore){
 const companies=new Map<string,{key:string;name:string;websiteUrl:string|null;logoSource:string|null}>();
 const add=(name:unknown,website:unknown,logo:unknown)=>{
  if(typeof name!=='string'||!name.trim())return;
  const clean=name.trim().slice(0,200),websiteUrl=companyWebsite(website);
  const host=websiteUrl?new URL(websiteUrl).hostname.toLowerCase().replace(/^www\./,''):'';
  const key=createHash('sha256').update(clean.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')+'|'+host).digest('hex').slice(0,32);
  const logoSource=typeof logo==='string'&&logo.length<=2_000_000&&/^data:image\/(?:png|jpeg|webp);base64,/.test(logo)?logo:null;
  const previous=companies.get(key);if(!previous||(!previous.logoSource&&logoSource))companies.set(key,{key,name:clean,websiteUrl,logoSource});
 };
 for(const membership of store.networkMemberships){
  if(membership.status!=='active'||membership.role==='visitor'||store.networks.get(membership.networkId)?.status!=='active')continue;
  const user=store.users.get(membership.userId),org=store.organizations.get(membership.organizationId);
  if(!user?.emailVerifiedAt||user.visitorNetworkId||!org)continue;
  // Only actual company records, never administrator names or personal avatars.
  const profile=org.networkProfile;
  if(membership.role==='network_admin'&&!profile?.companyName)continue;
  if(profile?.companyName||org.displayName||org.legalName)add(profile?.companyName||org.displayName||org.legalName,profile?.websiteUrl||org.websiteUrl,profile?.logoUrl);
  for(const page of org.additionalCompanyPages||[]){
   if(page.networkId===membership.networkId&&page.ownerUserId===membership.userId&&page.reviewStatus==='approved'&&page.profile?.status==='published')add(page.companyName,page.websiteUrl,page.profile.logoUrl);
  }
 }
 return [...companies.values()].sort((a,b)=>a.name.localeCompare(b.name,'de'));
}
