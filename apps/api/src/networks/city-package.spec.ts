import {describe,it,expect} from "vitest";
import {PortalStore} from "../core/portal.store";
import type {NetworkRecord} from "../core/domain";
import {CITY_NETWORKS} from "./city-networks";
import {defaultCityContributionSettings} from "./member-contribution";
import {cityPackagePlan,availableCityNetworks} from "./city-package";
import {pricing} from "./annual-membership";
import {reconcileCityMembers} from "./city-member-access";

function fixture(){
 const store=new PortalStore();store.networks.clear();store.networkBySlug.clear();store.networkOrders.clear();store.networkMemberships.splice(0);store.organizations.clear();store.users.clear();
 const now=new Date().toISOString();
 const networks=CITY_NETWORKS.map(c=>{const n:NetworkRecord={id:c.key,slug:c.slug,name:c.city,legalName:null,websiteUrl:null,logoUrl:null,primaryColor:"#536bdb",secondaryColor:"#30264f",status:"active",trialEndsAt:null,enabledModules:[],settings:{closedNetwork:true,selfRegistration:true,crossNetworkMatching:false,admissionRules:null},createdAt:now,updatedAt:now};n.settings=defaultCityContributionSettings(n);store.networks.set(n.id,n);store.networkBySlug.set(n.slug,n.id);return n;});
 const source=networks[0];return {store,networks,source,now,slugs:(count:number)=>networks.slice(0,count).map(n=>n.slug)};
}
describe("server-authoritative city package",()=>{
 it.each([[1,990,false],[5,4950,false],[9,8910,false],[10,14900,true],[50,14900,true],[80,14900,true]])("prices %i cities at %i cents and nationwide=%s",(count,minimum,nationwide)=>{
  const f=fixture(),before=JSON.stringify(f.source),plan=cityPackagePlan(f.store,f.source,f.slugs(count));
  expect(plan.cityPackage).toMatchObject({minimumMonthlyNetCents:minimum,nationwide});
  expect(plan.cityPackage!.networkIds).toHaveLength(nationwide?80:count);
  expect(pricing(plan.network).monthlyNetCents).toBe(minimum);
  expect(()=>pricing(plan.network,minimum+2500)).toThrow();
  expect(()=>pricing(plan.network,minimum-1)).toThrow();
  expect(JSON.stringify(f.source)).toBe(before);
 });
 it("rejects private, inactive, duplicate or missing primary cities and protects disabled policies",()=>{
  const f=fixture();
  for(const selection of [[],[f.source.slug,f.source.slug],[f.networks[1].slug],[f.source.slug,"bayer04leverkusen"],"all",[f.source.slug,null]]) expect(()=>cityPackagePlan(f.store,f.source,selection)).toThrow();
  f.networks[1].status="suspended" as NetworkRecord["status"];
  expect(()=>cityPackagePlan(f.store,f.source,f.slugs(2))).toThrow();
  f.source.settings.memberContribution!.enabled=false;
  expect(cityPackagePlan(f.store,f.source,[f.source.slug]).cityPackage).toBeUndefined();
  expect(()=>cityPackagePlan(f.store,f.source,f.slugs(3))).toThrow();
  expect(availableCityNetworks(f.store)).toHaveLength(79);
 });
 it("binds price versions to selected cities and leaves omitted scope unchanged",()=>{
  const f=fixture();expect(cityPackagePlan(f.store,f.source).network).toBe(f.source);
  const a=cityPackagePlan(f.store,f.source,f.slugs(5)),b=cityPackagePlan(f.store,f.source,[...f.slugs(4),f.networks[5].slug]);
  expect(a.cityPackage!.version).not.toBe(b.cityPackage!.version);
  expect(a.network.settings.memberContribution!.version).toBe(a.cityPackage!.version);
 });
 it("derives only booked memberships, persists scope, honors blocks, expires access without copying chats",()=>{
  const f=fixture(),p=cityPackagePlan(f.store,f.source,f.slugs(5)).cityPackage!;
  f.store.users.set("buyer",{id:"buyer",email:"buyer@example.test",passwordHash:"unused",firstName:"Test",lastName:"Buyer",accountRole:"user",emailVerifiedAt:f.now,createdAt:f.now});
  f.store.organizations.set("company",{id:"company",legalName:"Buyer GmbH",displayName:"Buyer",role:"both",websiteUrl:null,emailDomain:null,reviewStatus:"draft",submittedAt:null,approvedAt:null,createdAt:f.now});
  const source={id:"source",networkId:f.source.id,userId:"buyer",organizationId:"company",role:"member",status:"active",invitedByUserId:null,reviewedByUserId:null,reviewedAt:f.now,createdAt:f.now,updatedAt:f.now} as const;
  f.store.networkMemberships.push({...source});
  const order={id:"package",networkId:f.source.id,membershipId:"source",orderedByUserId:"buyer",kind:"member_annual",status:"accepted",serviceEndsAt:new Date(Date.now()+86400000).toISOString(),cityPackage:p} as any;
  f.store.networkOrders.set(order.id,order);
  reconcileCityMembers(f.store,"buyer");
  expect(f.store.networkMemberships.filter(m=>m.status==="active")).toHaveLength(5);
  expect(f.store.networkOrders.size).toBe(1);expect(f.store.networkContents.size).toBe(0);
  expect(f.store.networkMemberships.every(m=>p.networkIds.includes(m.networkId))).toBe(true);
  const derived=f.store.networkMemberships.find(m=>m.cityAccess)!;derived.status="suspended";
  reconcileCityMembers(f.store,"buyer");expect(derived.status).toBe("suspended");
  const snapshot=JSON.parse(f.store.snapshot());expect(snapshot.networkOrders.find(([id]:[string])=>id==="package")[1].cityPackage).toEqual(p);
  order.serviceEndsAt=new Date(Date.now()-1000).toISOString();reconcileCityMembers(f.store,"buyer");
  expect(f.store.networkMemberships.filter(m=>m.cityAccess&&m.status==="active")).toHaveLength(0);
  expect(f.store.networkMemberships[0].status).toBe("active");
 });
});
