import {describe,it,expect,vi,beforeEach,afterEach} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {PortalStore} from "../core/portal.store";
import {EmailService} from "../auth/email.service";
import {AuthService} from "../auth/auth.service";
import {NetworksService} from "./networks.service";
import {EventAutomationService} from "./event-automation.service";
import {EventReminderLedger} from "./event-reminder-ledger";
function fixture(){
 const store=new PortalStore();
 for(const id of ["owner","creator","initiator","member","other"]){store.users.set(id,{id,email:id+"@example.invalid",firstName:id,lastName:"Test",accountRole:id==="owner"?"platform_admin":"user",emailVerifiedAt:"2026-01-01",createdAt:"2026-01-01"} as any);store.organizations.set(id,{id,legalName:id,displayName:id,role:"both",reviewStatus:"draft",createdAt:"2026-01-01"} as any);}
 const auth={authenticate:(id:string)=>{const u=store.users.get(id);if(!u)throw Error("Unauthorized");return u;}} as unknown as AuthService;
 const email=new EmailService();vi.spyOn(email,"sendNetworkNote").mockResolvedValue();const service=new NetworksService(store,auth,email);
 const network=service.create("owner",{name:"Events Network",slug:"events-network"});service.setAccess("owner",network.id,{status:"active"});
 for(const id of ["creator","initiator","member"])store.networkMemberships.push({id:`membership-${id}`,networkId:network.id,userId:id,organizationId:id,role:id==="initiator"?"network_admin":"partner",status:"active",createdAt:"2026-01-01",updatedAt:"2026-01-01",complimentaryAccess:true} as any);
 const event=service.createContent("creator",network.id,{type:"event",title:"Meeting",description:"Description",startsAt:"2027-01-05T06:00:00Z",endsAt:"2027-01-05T07:00:00Z",status:"published",data:{category:"Netzwerkveranstaltung",mode:"Online",reminderMinutes:[1440,30]}});
 service.updateOwnAttendance("member",network.id,event.id,{response:"registered"});return {store,email,service,network,event};
}
describe("event automation and canonical reminder access",()=>{
 beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2027-01-01T10:00:00Z"));vi.stubEnv("EVENT_AUTOMATION_ENABLED","true");});
 afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
 it("keeps legacy event permissions and stored records unchanged while new features are disabled",()=>{
  const f=fixture();vi.stubEnv("EVENT_AUTOMATION_ENABLED","false");vi.stubEnv("VIDEO_MEETINGS_ENABLED","false");
  const before=JSON.stringify([...f.store.networkContents]);
  const input={type:"event",title:"Legacy event",description:"Legacy description",startsAt:"2027-01-05T06:00:00Z",endsAt:"2027-01-05T07:00:00Z",data:{category:"Netzwerkveranstaltung",mode:"Online"}};
  expect(()=>f.service.createContent("creator",f.network.id,input)).toThrow();
  expect(()=>f.service.updateContent("creator",f.network.id,f.event.id,{title:"Not yet enabled"})).toThrow();
  expect(()=>f.service.createContent("initiator",f.network.id,{...input,recurrenceRule:{frequency:"weekly"}})).toThrow();
  expect(()=>f.service.createContent("initiator",f.network.id,{...input,data:{...input.data,meetingProvider:"internal"}})).toThrow();
  expect(()=>f.service.updateContent("initiator",f.network.id,f.event.id,{data:{meetingProvider:"internal"}})).toThrow();
  expect(f.service.materializeUpcomingEvents()).toBe(0);expect(JSON.stringify([...f.store.networkContents])).toBe(before);
  expect(f.service.createContent("initiator",f.network.id,input).createdByUserId).toBe("initiator");
 });
 it("reminds only registered members and opens the exact event in the correct network",async()=>{
  const f=fixture();vi.setSystemTime(new Date("2027-01-05T05:30:01Z"));const candidates=f.service.eventReminderCandidates();expect(candidates).toHaveLength(1);
  expect(await f.service.deliverEventReminder(candidates[0])).toBe(true);expect(f.email.sendNetworkNote).toHaveBeenCalledWith("member@example.invalid",f.network.name,expect.stringContaining("Meeting"),expect.any(String),"Veranstaltung öffnen",`/portal/netzwerk/events-network/veranstaltungen?event=${f.event.id}`);
 });
 it("rechecks RSVP, verification, membership, visibility, module and network immediately before sending",async()=>{
  const mutations=[(f:ReturnType<typeof fixture>)=>{f.service.updateOwnAttendance("member",f.network.id,f.event.id,{response:"declined"});},
   (f:ReturnType<typeof fixture>)=>{f.store.users.get("member")!.emailVerifiedAt=null;},
   (f:ReturnType<typeof fixture>)=>{f.store.networkMemberships.find(m=>m.userId==="member")!.status="suspended" as any;},
   (f:ReturnType<typeof fixture>)=>{f.event.visibility="administrators";},
   (f:ReturnType<typeof fixture>)=>{f.network.settings.features={...f.network.settings.features,events:false};},
   (f:ReturnType<typeof fixture>)=>{f.network.status="suspended";},
   (f:ReturnType<typeof fixture>)=>{f.event.data.eventStatus="cancelled";}];
  for(const mutate of mutations){vi.setSystemTime(new Date("2027-01-01T10:00:00Z"));const f=fixture();vi.setSystemTime(new Date("2027-01-05T05:30:01Z"));const [candidate]=f.service.eventReminderCandidates();mutate(f);expect(await f.service.deliverEventReminder(candidate)).toBe(false);expect(f.email.sendNetworkNote).not.toHaveBeenCalled();}
 });
 it("materializes a rolling horizon without changing old dates or registrations",()=>{
  const f=fixture();const root=f.service.createContent("creator",f.network.id,{type:"event",title:"Weekly",description:"Weekly event",startsAt:"2027-01-05T06:00:00Z",endsAt:"2027-01-05T07:00:00Z",recurrenceRule:{frequency:"weekly"},data:{category:"Netzwerkveranstaltung"}});
  const before=f.store.networkContents.size,attendance=f.store.networkAttendances.size;vi.setSystemTime(new Date("2027-02-01T10:00:00Z"));expect(f.service.materializeUpcomingEvents()).toBeGreaterThan(0);expect(f.store.networkContents.size).toBeGreaterThan(before);expect(f.store.networkAttendances.size).toBe(attendance);expect(f.service.materializeUpcomingEvents()).toBe(0);expect(root.startsAt).toBe("2027-01-05T06:00:00.000Z");
 });
 it("only lets creator and initiator stop a series; future RSVP records are preserved",()=>{
  const f=fixture();const root=f.service.createContent("creator",f.network.id,{type:"event",title:"Weekly",description:"Weekly event",startsAt:"2027-01-05T06:00:00Z",endsAt:"2027-01-05T07:00:00Z",recurrenceRule:{frequency:"weekly",count:3},data:{category:"Netzwerkveranstaltung"}});
  const child=[...f.store.networkContents.values()].find(e=>e.data.eventSeriesRootId===root.id&&e.id!==root.id)!;f.service.updateOwnAttendance("member",f.network.id,child.id,{response:"registered"});
  expect(()=>f.service.stopEventSeries("member",f.network.id,child.id)).toThrow();expect(()=>f.service.stopEventSeries("other",f.network.id,child.id)).toThrow();
  const records=f.store.networkAttendances.size;expect(f.service.stopEventSeries("initiator",f.network.id,child.id)).toEqual({stopped:true,cancelled:3});expect(f.store.networkAttendances.size).toBe(records);expect(f.service.materializeUpcomingEvents()).toBe(0);expect(child.data.eventStatus).toBe("cancelled");
 });
 it("validates reminder offsets and refuses incomplete internal meetings without altering stored content",()=>{
  const f=fixture();for(const reminderMinutes of ["30",[1],[30,30],["30"]])expect(()=>f.service.updateContent("creator",f.network.id,f.event.id,{data:{reminderMinutes}})).toThrow();
  expect(()=>f.service.updateContent("creator",f.network.id,f.event.id,{endsAt:null,data:{meetingProvider:"internal"}})).toThrow();expect(f.store.networkContents.get(f.event.id)!.endsAt).not.toBeNull();
 });
 it("worker is gated, uses durable claims and never blindly resends an ambiguous provider handoff",async()=>{
  const f=fixture(),claims=new Set<string>(),statuses:string[]=[];vi.spyOn(f.store,"persist").mockResolvedValue();
  const ledger={ready:true,claim:vi.fn(async(key:string)=>{if(claims.has(key))return false;claims.add(key);return true;}),finish:vi.fn(async(_key:string,status:string)=>{statuses.push(status);})} as unknown as EventReminderLedger;
  const worker=new EventAutomationService(f.store,f.service,ledger);vi.stubEnv("EVENT_AUTOMATION_ENABLED","false");vi.setSystemTime(new Date("2027-01-05T05:30:01Z"));await worker.tick();expect(ledger.claim).not.toHaveBeenCalled();
  vi.stubEnv("EVENT_AUTOMATION_ENABLED","true");vi.stubEnv("SENDGRID_API_KEY","synthetic-test");vi.stubEnv("MAIL_FROM_EMAIL","test@example.invalid");vi.mocked(f.email.sendNetworkNote).mockRejectedValueOnce(Error("Timeout"));
  await worker.tick();await worker.tick();expect(f.email.sendNetworkNote).toHaveBeenCalledTimes(1);expect(statuses).toEqual(["uncertain"]);
 });
});
describe("durable reminder receipts",()=>{
 afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});
 it("does not stop portal startup when the optional reminder ledger cannot initialize",async()=>{
  vi.stubEnv("EVENT_AUTOMATION_ENABLED","true");vi.stubEnv("NODE_ENV","production");vi.stubEnv("DATABASE_URL","postgres://synthetic:synthetic@127.0.0.1:1/synthetic");
  const ledger=new EventReminderLedger();vi.spyOn(ledger,"initialize").mockRejectedValue(Error("Synthetic ledger failure"));
  await expect(ledger.onModuleInit()).resolves.toBeUndefined();expect(ledger.ready).toBe(false);await expect(ledger.claim("test")).rejects.toThrow();
 });
 it("survives a ledger restart, atomically claims once and stores no addresses or event descriptions",async()=>{
  const db=new PGlite();const sql={unsafe:async(q:string,args:any[]=[])=>{if(q.includes("CREATE TABLE")){await db.exec(q);return [];}return (await db.query(q,args)).rows;}};
  try{const first=new EventReminderLedger();await first.initialize(sql);const key='["network-a","event-a","user-a","2027-01-01",30]';
   expect(await first.claim(key)).toBe(true);expect(await first.claim(key)).toBe(false);await first.finish(key,"sent");const restarted=new EventReminderLedger();await restarted.initialize(sql);expect(await restarted.claim(key)).toBe(false);
   const rows=(await db.query("SELECT * FROM un_event_reminder_receipts")).rows as any[];expect(rows[0].reminder_key).toMatch(/^[a-f0-9]{64}$/);expect(rows[0].status).toBe("sent");expect(JSON.stringify(rows)).not.toContain("user-a");
  }finally{await db.close();}
 },30000);
});
