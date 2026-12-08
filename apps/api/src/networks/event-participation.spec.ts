import {describe,it,expect} from "vitest";
import {PortalStore} from "../core/portal.store";
import {NetworksService} from "./networks.service";
import {EmailService} from "../auth/email.service";
import type {AuthService} from "../auth/auth.service";
function fixture(){
 const store=new PortalStore();
 for(const id of ["owner","initiator","creator","member","other","visitor"]){store.users.set(id,{id,email:id+"@example.test",firstName:id,lastName:"Test",accountRole:id==="owner"?"platform_admin":"user",emailVerifiedAt:"2026-01-01",createdAt:"2026-01-01"} as any);store.organizations.set(id,{id,legalName:id,displayName:id,role:"both",reviewStatus:"draft",createdAt:"2026-01-01"} as any);}
 const auth={authenticate:(token:string)=>{const u=store.users.get(token);if(!u)throw Error("Unauthorized");return u;}} as unknown as AuthService;
 const service=new NetworksService(store,auth,new EmailService());
 const network=service.create("owner",{name:"Attendance Network",slug:"attendance-network"});service.setAccess("owner",network.id,{status:"active"});
 for(const id of ["initiator","creator","member","visitor"])store.networkMemberships.push({id:"membership-"+id,networkId:network.id,userId:id,organizationId:id,role:id==="initiator"?"network_admin":id==="visitor"?"visitor":"partner",status:"active",createdAt:"2026-01-01T00:00:00Z",updatedAt:"2026-01-01T00:00:00Z",complimentaryAccess:true} as any);
 const event=service.createContent("initiator",network.id,{type:"event",title:"Meeting",description:"Member meeting",status:"published",startsAt:new Date(Date.now()+86400000).toISOString(),data:{category:"Netzwerkveranstaltung",mode:"Vor Ort",organizer:"creator"}});
 event.createdByUserId="creator";
 const memberId=store.networkMemberships.find(m=>m.userId==="member")!.id;
 return {store,service,network,event,memberId};
}
describe("event participation and organizer permissions",()=>{
 it("allows PDF exports only for the event creator and initiator in the correct network",async()=>{
  const f=fixture();
  await expect(f.service.exportAttendancePdf("member",f.network.id,f.event.id,{})).rejects.toThrow(/exportieren/);
  await expect(f.service.exportAttendancePdf("other",f.network.id,f.event.id,{})).rejects.toThrow();
  await expect(f.service.exportAttendancePdf("creator","foreign",f.event.id,{})).rejects.toThrow();
  const file=await f.service.exportAttendancePdf("creator",f.network.id,f.event.id,{search:"member",response:"pending"});
  expect(file.contentType).toBe("application/pdf");expect(file.filename.endsWith(".pdf")).toBe(true);expect(Buffer.from(file.base64,"base64").subarray(0,5).toString()).toBe("%PDF-");
 });
 it("filters by Berlin calendar date rather than UTC date",()=>{
  const f=fixture();f.event.startsAt="2026-06-01T22:30:00Z";
  expect(f.service.eventParticipation("owner",f.network.id,{from:"2026-06-02",until:"2026-06-02"}).eventCount).toBe(1);
  expect(f.service.eventParticipation("owner",f.network.id,{from:"2026-06-01",until:"2026-06-01"}).eventCount).toBe(0);
 });
 it.each(["Vor Ort","Online","Hybrid"])("keeps RSVP and attendance independent for %s",mode=>{
  const f=fixture();f.event.data.mode=mode;
  f.service.updateOwnAttendance("member",f.network.id,f.event.id,{response:"registered"});
  expect(f.service.attendance("creator",f.network.id,f.event.id).find(r=>r.membershipId===f.memberId)?.attendance).toBe("pending");
  expect(()=>f.service.eventParticipation("owner",f.network.id,{from:"2026-02-30"})).toThrow(/Kalenderdatum/);
 });
 it("shows the full roster to the creator and initiator, only own data to members",()=>{
  const f=fixture();
  expect(f.service.attendance("creator",f.network.id,f.event.id,true)).toHaveLength(3);
  expect(f.service.attendance("initiator",f.network.id,f.event.id,true).every(r=>r.response==="pending")).toBe(true);
  expect(f.service.attendance("initiator",f.network.id,f.event.id)).toEqual([]);
  expect(f.store.networkAttendances.size).toBe(0);
  expect(f.service.attendance("member",f.network.id,f.event.id)).toEqual([]);
  f.service.updateOwnAttendance("member",f.network.id,f.event.id,{response:"registered",guestNames:["Guest"],companionCount:1});
  expect(f.service.attendance("member",f.network.id,f.event.id)).toHaveLength(1);
  const marked=f.service.updateMemberAttendance("creator",f.network.id,f.event.id,f.memberId,{response:"registered",attendance:"present",guestNames:["Guest"],companionCount:1});
  expect(marked.attendance).toBe("present");expect(marked.history).toHaveLength(2);
  f.service.updateOwnAttendance("member",f.network.id,f.event.id,{response:"registered",attendance:"absent",note:"Changed note"});
  expect(f.service.attendance("member",f.network.id,f.event.id)[0].attendance).toBe("present");
  expect(()=>f.service.updateMemberAttendance("member",f.network.id,f.event.id,f.memberId,{response:"registered",attendance:"present"})).toThrow(/Veranstalter/);
  expect(()=>f.service.attendance("other",f.network.id,f.event.id)).toThrow();
  expect(()=>f.service.eventParticipation("creator",f.network.id)).toThrow();
 });
 it("distinguishes confirmed no-shows, unanswered and unchecked, excludes cancelled/draft events",()=>{
  const f=fixture();f.event.startsAt="2026-06-01T10:00:00Z";f.event.endsAt="2026-06-01T12:00:00Z";
  f.service.updateMemberAttendance("creator",f.network.id,f.event.id,f.memberId,{response:"registered",attendance:"pending"});
  let r=f.service.eventParticipation("initiator",f.network.id).members.find(m=>m.membershipId===f.memberId)!;
  expect(r).toMatchObject({registered:1,present:0,noShows:0,unchecked:1});
  f.service.updateMemberAttendance("initiator",f.network.id,f.event.id,f.memberId,{response:"registered",attendance:"absent"});
  r=f.service.eventParticipation("initiator",f.network.id).members.find(m=>m.membershipId===f.memberId)!;expect(r.noShows).toBe(1);
  f.service.updateMemberAttendance("creator",f.network.id,f.event.id,f.memberId,{response:"declined",attendance:"absent"});
  r=f.service.eventParticipation("owner",f.network.id).members.find(m=>m.membershipId===f.memberId)!;expect(r.noShows).toBe(0);expect(r.declined).toBe(1);
  expect(f.service.eventParticipation("owner",f.network.id).members.find(m=>m.memberName.startsWith("creator"))?.unanswered).toBe(1);
  expect(f.service.eventParticipation("owner",f.network.id,{from:"2026-07-01"}).eventCount).toBe(0);
  f.event.data.eventStatus="cancelled";expect(f.service.eventParticipation("owner",f.network.id).eventCount).toBe(0);
  f.event.data.eventStatus="";f.event.status="draft";expect(f.service.eventParticipation("owner",f.network.id).eventCount).toBe(0);
 });
 it("enforces event ownership, tenant boundaries, visitor restrictions and history persistence",()=>{
  const f=fixture();
  const another=f.service.create("owner",{name:"Other Network",slug:"other-attendance"});f.service.setAccess("owner",another.id,{status:"active"});
  expect(()=>f.service.attendance("creator",another.id,f.event.id)).toThrow();
  expect(()=>f.service.updateMemberAttendance("creator",f.network.id,f.event.id,"foreign-member",{response:"declined"})).toThrow();
  const visitor=f.store.users.get("visitor")!;visitor.visitorNetworkId=f.network.id;
  f.event.createdByUserId="visitor";
  expect(f.service.attendance("visitor",f.network.id,f.event.id)).toEqual([]);
  expect(()=>f.service.updateMemberAttendance("visitor",f.network.id,f.event.id,f.memberId,{response:"registered"})).toThrow();
  f.event.createdByUserId="creator";
  f.service.updateMemberAttendance("creator",f.network.id,f.event.id,f.memberId,{response:"pending",attendance:"pending",note:"Notice"});
  f.service.updateMemberAttendance("creator",f.network.id,f.event.id,f.memberId,{response:"declined",attendance:"pending",note:"Notice"});
  const record=[...f.store.networkAttendances.values()][0];expect(record.history).toHaveLength(2);expect(record.history![1].before?.response).toBe("pending");
  const copy=new PortalStore();(copy as any).hydrate(JSON.parse(f.store.snapshot()));expect(copy.networkAttendances.get(record.id)?.history).toHaveLength(2);
 });
});
