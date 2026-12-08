import {describe,it,expect,vi,beforeEach,afterEach} from "vitest";
import {randomUUID} from "node:crypto";
import {PortalStore} from "../core/portal.store";
import {EmailService} from "../auth/email.service";
import {AuthService} from "../auth/auth.service";
import {NetworksService} from "./networks.service";
import {signPresence,verifyPresence,mergePresence,onlinePresenceMinutes,type MeetingPresence} from "./meeting-presence";
const secret="synthetic-presence-secret-at-least-32-characters";
function fixture(){
 const current=Date.now();vi.setSystemTime(new Date("2027-01-05T05:30:00Z"));
 const store=new PortalStore();vi.spyOn(store,"persist").mockResolvedValue();for(const id of ["owner","creator","member","other"]){store.users.set(id,{id,email:id+"@example.invalid",firstName:id,lastName:"Test",accountRole:id==="owner"?"platform_admin":"user",emailVerifiedAt:"2026-01-01",createdAt:"2026-01-01"} as any);store.organizations.set(id,{id,legalName:id,displayName:id,role:"both",reviewStatus:"draft",createdAt:"2026-01-01"} as any);}
 const auth={authenticate:(id:string)=>store.users.get(id)!} as unknown as AuthService,service=new NetworksService(store,auth,new EmailService());const network=service.create("owner",{name:"Presence Network",slug:"presence-network"});service.setAccess("owner",network.id,{status:"active"});
 for(const id of ["creator","member"])store.networkMemberships.push({id:`membership-${id}`,networkId:network.id,userId:id,organizationId:id,role:"partner",status:"active",createdAt:"2026-01-01",updatedAt:"2026-01-01",complimentaryAccess:true} as any);
 const event=service.createContent("creator",network.id,{type:"event",title:"Meeting",description:"Internal meeting",startsAt:"2027-01-05T06:00:00Z",endsAt:"2027-01-05T07:00:00Z",data:{category:"Netzwerkveranstaltung",mode:"Online",meetingProvider:"internal"}});service.updateOwnAttendance("member",network.id,event.id,{response:"registered"});
 vi.setSystemTime(current);const message:MeetingPresence={version:1,sessionId:randomUUID(),networkId:network.id,eventId:event.id,userId:"member",membershipId:"membership-member",kind:"joined",at:new Date().toISOString()};
 const send=(value:MeetingPresence)=>{const auth=signPresence(value,secret);return service.recordMeetingPresence(value,auth.timestamp,auth.signature);};
 return {store,service,network,event,message,send};
}
describe("trusted online attendance",()=>{
 beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2027-01-05T06:01:00Z"));vi.stubEnv("VIDEO_MEETINGS_ENABLED","true");vi.stubEnv("VIDEO_PRESENCE_SECRET",secret);});
 afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
 it("rejects forged, changed, stale and cross-network callbacks",async()=>{
  const f=fixture(),signed=signPresence(f.message,secret);expect(()=>verifyPresence({...f.message,userId:"other"},secret,signed.timestamp,signed.signature)).toThrow();expect(()=>verifyPresence(f.message,secret,String(Number(signed.timestamp)-121),signed.signature)).toThrow();
  await expect(f.service.recordMeetingPresence(f.message,signed.timestamp,"a".repeat(64))).rejects.toThrow();
  await expect(f.send({...f.message,networkId:"foreign"})).rejects.toThrow();await expect(f.send({...f.message,userId:"other"})).rejects.toThrow();expect([...f.store.networkAttendances.values()][0].attendance).toBe("pending");
 });
 it("marks an authenticated room join present exactly once and persists confirmed duration",async()=>{
  const f=fixture();await f.send(f.message);await f.send(f.message);let row=f.service.attendance("creator",f.network.id,f.event.id,true).find(r=>r.memberUserId==="member")!;expect(row.attendance).toBe("present");expect(row.history?.filter(h=>h.actorUserId==="video-server")).toHaveLength(1);
  vi.setSystemTime(new Date("2027-01-05T06:13:00Z"));await f.send({...f.message,kind:"left",at:new Date().toISOString()});row=f.service.attendance("creator",f.network.id,f.event.id,true).find(r=>r.memberUserId==="member")!;expect(row.onlineMinutes).toBe(12);expect(row.meetingPresence).toHaveLength(1);expect(f.store.persist).toHaveBeenCalled();
 });
 it("does not mark access requests present or let a member forge presence through RSVP",()=>{
  const f=fixture();vi.setSystemTime(new Date("2027-01-05T05:30:00Z"));f.service.updateOwnAttendance("member",f.network.id,f.event.id,{response:"registered",attendance:"present",meetingPresence:[{joinedAt:"forged"}]});const row=f.service.attendance("member",f.network.id,f.event.id)[0];expect(row.attendance).toBe("pending");expect(row.meetingPresence).toBeUndefined();
 });
 it("preserves a late leave after membership revocation but rejects a new session",async()=>{
  const f=fixture();await f.send(f.message);f.store.networkMemberships.find(m=>m.userId==="member")!.status="suspended" as any;vi.setSystemTime(new Date("2027-01-05T06:04:00Z"));await expect(f.send({...f.message,kind:"left",at:new Date().toISOString()})).resolves.toEqual({accepted:true});await expect(f.send({...f.message,sessionId:randomUUID(),at:new Date().toISOString()})).rejects.toThrow();
 });
 it("keeps per-member attendance private and enforces the event time window and activation gate",async()=>{
  const f=fixture();await f.send(f.message);expect(f.service.attendance("creator",f.network.id,f.event.id,true).some(r=>r.memberUserId==="member")).toBe(true);expect(()=>f.service.attendance("other",f.network.id,f.event.id,true)).toThrow();
  vi.stubEnv("VIDEO_MEETINGS_ENABLED","false");await expect(f.send(f.message)).rejects.toThrow();vi.stubEnv("VIDEO_MEETINGS_ENABLED","true");await expect(f.send({...f.message,at:"2027-01-05T04:00:00.000Z"})).rejects.toThrow();
 });
 it("accepts reordered deliveries idempotently and never counts unconfirmed time as online",()=>{
  const f=fixture(),left={...f.message,kind:"left" as const,at:"2027-01-05T06:10:00.000Z"};let sessions=mergePresence([],left);sessions=mergePresence(sessions,f.message);expect(onlinePresenceMinutes(sessions,f.event.endsAt)).toBe(9);expect(mergePresence(sessions,left)).toEqual(sessions);
  expect(onlinePresenceMinutes(mergePresence([],f.message),f.event.endsAt)).toBe(0);
 });
});
