import {describe,it,expect,vi,afterEach} from 'vitest';
import sharp from 'sharp';
import {registeredCompanyShowcase,companyWebsite} from './company-showcase';
import {CompanyShowcaseController} from './company-showcase.controller';
import {decodeCompanyLogo} from './company-showcase-logo';
import type {PortalStore} from '../core/portal.store';
function fixture(){
 const member={id:'membership-private',networkId:'network-private',userId:'user-private',organizationId:'organization-private',status:'active',role:'partner',homepageGrants:{members:{enabled:false}}};
 const org={id:member.organizationId,displayName:'Example GmbH',legalName:'Example GmbH',websiteUrl:'https://example.com/',networkProfile:{companyName:'Example GmbH',logoUrl:null,contactName:'PRIVATE CONTACT',contactEmail:'private@example.invalid',contactPhotoUrl:'PRIVATE PORTRAIT',websiteUrl:'https://example.com/'}};
 const store={networkMemberships:[member],networks:new Map([[member.networkId,{status:'active'}]]),users:new Map([[member.userId,{emailVerifiedAt:'2026-01-01',firstName:'PRIVATE FIRST',lastName:'PRIVATE LAST'}]]),organizations:new Map([[member.organizationId,org]]),homepageReadsSafe:()=>true} as unknown as PortalStore;
 return {store,member,org};
}
afterEach(()=>vi.unstubAllEnvs());
describe('operator-authorized public company band',()=>{
 it('renders existing simple SVG logos as bounded WebP, without publishing vector source',async()=>{
  const f=fixture();vi.stubEnv('PUBLIC_COMPANY_SHOWCASE_ENABLED','true');
  f.org.networkProfile.logoUrl=('data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1180 1080" data-name="Ebene 2" id="Ebene_2"><g fill="#111" data-name="Ebene 1" id="Ebene_1-2"><path d="M0 0 L1180 0 L1180 1080 Z"/></g></svg>').toString('base64')) as never;
  const controller=new CompanyShowcaseController(f.store),key=controller.list().companies[0].key,response={setHeader:vi.fn(),send:vi.fn((b:Buffer)=>b)};
  expect(controller.list().companies[0].logoPath).not.toBeNull();
  const output=await controller.logo(key,response),meta=await sharp(output).metadata();expect(meta.format).toBe('webp');expect(meta.height).toBeLessThanOrEqual(128);
 });
 it('rejects SVG scripts, links, fonts, entities, CSS, embedded images and malformed documents',()=>{
  for(const body of ['<script>alert(1)</script>','<image href="https://example.com/a.png"/>','<path onload="alert(1)"/>','<foreignObject/>','<path fill="url(https://example.com/x)"/>','<style>@import "https://example.com";</style>','<path d="&entity;"/>','<g></path>','<path style="fill:red"/>'])expect(decodeCompanyLogo('data:image/svg+xml;base64,'+Buffer.from('<svg>'+body+'</svg>').toString('base64'))).toBeNull();
  expect(decodeCompanyLogo('data:image/svg+xml;base64,'+Buffer.from('<!DOCTYPE svg><svg/>').toString('base64'))).toBeNull();
 });
 it('publishes only company identity, never people, contact data, membership IDs or network affiliation; never changes consents',()=>{
  const f=fixture(),before=JSON.stringify(f.member.homepageGrants);vi.stubEnv('PUBLIC_COMPANY_SHOWCASE_ENABLED','true');
  const dto=new CompanyShowcaseController(f.store).list();expect(dto.companies).toEqual([{key:expect.stringMatching(/^[a-f0-9]{32}$/),name:'Example GmbH',websiteUrl:'https://example.com/',logoPath:null}]);
  for(const secret of ['PRIVATE','network-private','membership-private','organization-private','private@example'])expect(JSON.stringify(dto)).not.toContain(secret);
  expect(JSON.stringify(f.member.homepageGrants)).toBe(before);
 });
 it('deduplicates the same company across networks and accounts without exposing those memberships',()=>{
  const f=fixture();f.store.networkMemberships.push({...f.member,id:'second'} as never);expect(registeredCompanyShowcase(f.store)).toHaveLength(1);
 });
 it('excludes incomplete registrations, inactive networks, visitors and suspended memberships',()=>{
  for(const mutate of [(f:ReturnType<typeof fixture>)=>{f.member.status='suspended';},(f:ReturnType<typeof fixture>)=>{f.member.role='visitor';},(f:ReturnType<typeof fixture>)=>{f.store.users.get(f.member.userId)!.emailVerifiedAt=null;},(f:ReturnType<typeof fixture>)=>{f.store.networks.get(f.member.networkId)!.status='suspended';}]){const f=fixture();mutate(f);expect(registeredCompanyShowcase(f.store)).toEqual([]);}
 });
 it('rejects credential-bearing, token, internal and script URLs without requesting external assets',()=>{
  for(const value of ['javascript:alert(1)','https://name:password@example.com','https://example.com?session=secret','http://127.0.0.1/','http://localhost/'])expect(companyWebsite(value)).toBeNull();
  expect(companyWebsite('https://example.com/#test')).toBe('https://example.com/');
 });
 it('fails closed until enabled and while persistence is unhealthy',()=>{
  const f=fixture(),controller=new CompanyShowcaseController(f.store);expect(()=>controller.list()).toThrow();vi.stubEnv('PUBLIC_COMPANY_SHOWCASE_ENABLED','true');f.store.homepageReadsSafe=()=>false;expect(()=>controller.list()).toThrow();
 });
 it('serves bounded real logo images only while the company remains eligible, including after a cache hit',async()=>{
  const f=fixture();vi.stubEnv('PUBLIC_COMPANY_SHOWCASE_ENABLED','true');
  const image=await sharp({create:{width:800,height:400,channels:4,background:'#536bdb'}}).png().toBuffer();f.org.networkProfile.logoUrl=('data:image/png;base64,'+image.toString('base64')) as never;
  const controller=new CompanyShowcaseController(f.store),key=controller.list().companies[0].key,response={setHeader:vi.fn(),send:vi.fn((b:Buffer)=>b)};
  const bytes=await controller.logo(key,response),metadata=await sharp(bytes).metadata();expect(metadata.format).toBe('webp');expect(metadata.width).toBeLessThanOrEqual(320);expect(metadata.height).toBeLessThanOrEqual(128);
  expect(response.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');f.member.status='suspended';await expect(controller.logo(key,response)).rejects.toThrow();
 });
});
