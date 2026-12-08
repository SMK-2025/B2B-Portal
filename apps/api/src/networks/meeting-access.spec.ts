import {generateKeyPairSync} from "node:crypto";
import {afterEach,beforeEach,describe,it,expect,vi} from "vitest";
import {PortalStore} from "../core/portal.store";
import {NetworksService} from "./networks.service";
import {EmailService} from "../auth/email.service";
import type {AuthService} from "../auth/auth.service";
import {verifyMeetingTicket} from "./meeting-ticket";

const keys=generateKeyPairSync("ed25519",{privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
function fixture(){
 const store=new PortalStore();
 for(const id of ["owner","initiator","creator","member","other","visitor"]){
  store.users.set(id,{id,email:id+"@example.invalid",firstName:id,lastName:"Test",accountRole:id==="owner"?"platform_admin":"user",emailVerifiedAt:"2026-01-01",createdAt:"2026-01-01"} as any);
  store.organizations.set(id,{id,legalName:id,displayName:id,role:"both",reviewStatus:"draft",createdAt:"2026-01-01"} as any);
 }
 const auth={authenticate:(token:string)=>{const u=store.users.get(token);if(!u)throw Error("Unauthorized");return u;}} as unknown as AuthService;
 const service=new NetworksService(store,auth,new EmailService());
 const network=service.create("owner",{name:"Video Network",slug:"video-network"});
 service.setAccess("owner",network.id,{status:"active"});
 for(const id of ["initiator","creator","member","visitor"])store.networkMemberships.push({id:"membership-"+id,networkId:network.id,userId:id,organizationId:id,
  role:id==="initiator"?"network_admin":id==="visitor"?"visitor":"partner",status:"active",createdAt:"2026-01-01",updatedAt:"2026-01-01",complimentaryAccess:true} as any);
 const event=service.createContent("creator",network.id,{type:"event",title:"Meeting",description:"Internal",status:"published",
  startsAt:new Date(Date.now()+10*60000).toISOString(),endsAt:new Date(Date.now()+70*60000).toISOString(),
  data:{category:"Netzwerkveranstaltung",mode:"Online",meetingProvider:"internal"}});
 service.updateOwnAttendance("member",network.id,event.id,{response:"registered"});
 return {store,service,network,event};
}
describe("canonical member-only meeting access",()=>{
 beforeEach(()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
  vi.stubEnv("VIDEO_MEETINGS_ENABLED","true");vi.stubEnv("VIDEO_SIGNAL_URL","wss://video.example.invalid/meeting");vi.stubEnv("VIDEO_SIGNING_PRIVATE_KEY",keys.privateKey);
  vi.stubEnv("VIDEO_PRESENCE_SECRET","synthetic-presence-secret-32-characters");
 });
 afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
 it("issues participant access only after RSVP and grants host rights to creator and initiator",()=>{
  const f=fixture();
  for(const [actor,role] of [["member","participant"],["creator","host"],["initiator","host"]]){
   const grant=f.service.meetingAccess(actor,f.network.id,f.event.id);
   expect(verifyMeetingTicket(grant.token,keys.publicKey,{networkId:f.network.id,eventId:f.event.id})).toMatchObject({userId:actor,role});
  }
 });
 it("does not give implicit entry to operators, visitors or users of another network",()=>{
  const f=fixture();for(const actor of ["owner","other","visitor","unknown"])
   expect(()=>f.service.meetingAccess(actor,f.network.id,f.event.id)).toThrow();
  const foreign=f.service.create("owner",{name:"Other Network",slug:"other-video"});f.service.setAccess("owner",foreign.id,{status:"active"});
  expect(()=>f.service.meetingAccess("member",foreign.id,f.event.id)).toThrow();
 });
 it("rechecks RSVP, verification, membership and feature activation on every renewal",()=>{
  const f=fixture();
  f.service.updateOwnAttendance("member",f.network.id,f.event.id,{response:"declined"});
  expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow(/Teilnahme/);
  f.service.updateOwnAttendance("member",f.network.id,f.event.id,{response:"registered"});
  f.store.users.get("member")!.emailVerifiedAt=null;
  expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow();
  f.store.users.get("member")!.emailVerifiedAt="2026-01-01";
  const membership=f.store.networkMemberships.find(m=>m.userId==="member")!;
  membership.status="suspended" as any;expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow();
  membership.status="active";f.network.settings.features={...f.network.settings.features,events:false};
  expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow();
 });
 it("never changes legacy online or in-person events into internal meetings",()=>{
  const f=fixture();f.event.data.meetingProvider="external";
  expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow();
  f.event.data.meetingProvider="internal";f.event.data.mode="Vor Ort";
  expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow();
 });
 it("rejects unpublished, cancelled, inaccessible and blocked network meetings",()=>{
  const f=fixture();f.event.status="draft";expect(()=>f.service.meetingAccess("creator",f.network.id,f.event.id)).toThrow();
  f.event.status="published";f.event.data.eventStatus="cancelled";expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow();
  delete f.event.data.eventStatus;f.event.visibility="administrators";expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow();
  f.event.visibility="members";f.network.status="suspended";expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow();
 });
 it("enforces meeting start, end and duration rather than leaving rooms permanently open",()=>{
  const f=fixture();f.event.startsAt=new Date(Date.now()+16*60000).toISOString();
  expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow(/Zeitfenster/);
  f.event.startsAt=new Date(Date.now()-90*60000).toISOString();f.event.endsAt=new Date(Date.now()-15*60000).toISOString();
  expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow(/Zeitfenster/);
  f.event.endsAt=null;expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow(/Zeitfenster/);
 });
 it("fails closed unless explicitly enabled with a valid signing key and protected endpoint",()=>{
  const f=fixture();vi.stubEnv("VIDEO_MEETINGS_ENABLED","false");
  expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow(/freigeschaltet/);
  vi.stubEnv("VIDEO_MEETINGS_ENABLED","true");vi.stubEnv("VIDEO_SIGNAL_URL","ws://video.example.invalid/meeting");
  expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow(/geschützte/);
  vi.stubEnv("VIDEO_SIGNAL_URL","wss://video.example.invalid/meeting");vi.stubEnv("VIDEO_SIGNING_PRIVATE_KEY","invalid");
  expect(()=>f.service.meetingAccess("member",f.network.id,f.event.id)).toThrow(/konfiguriert/);
 });
});
