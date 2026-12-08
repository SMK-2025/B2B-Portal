import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {PortalStore} from '../core/portal.store';
import {NetworksService} from './networks.service';
import {EmailService} from '../auth/email.service';
import type {AuthService} from '../auth/auth.service';
import {verifyMeetingTicket} from './meeting-ticket';
import {PRIVATE_CHAT_VIDEO} from './member-chat-video';
const keys=generateKeyPairSync('ed25519',{privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
function fixture(){
 const store=new PortalStore();for(const id of ['owner','initiator','alice','bob','outsider','visitor']){store.users.set(id,{id,email:id+'@example.invalid',firstName:id,lastName:'Test',accountRole:id==='owner'?'platform_admin':'user',emailVerifiedAt:'2026-01-01',createdAt:'2026-01-01'} as any);store.organizations.set(id,{id,legalName:id,displayName:id,role:'both',reviewStatus:'draft',createdAt:'2026-01-01'} as any);}
 const auth={authenticate:(token:string)=>{const u=store.users.get(token);if(!u)throw Error('Unauthorized');return u;}} as unknown as AuthService;
 const email=new EmailService();vi.spyOn(email,'sendNetworkNote').mockResolvedValue();const service=new NetworksService(store,auth,email),network=service.create('owner',{name:'Private Video',slug:'private-video'});service.setAccess('owner',network.id,{status:'active'});
 for(const id of ['alice','bob','outsider','initiator','visitor'])store.networkMemberships.push({id:'membership-'+id,networkId:network.id,userId:id,organizationId:id,role:id==='initiator'?'network_admin':id==='visitor'?'visitor':'partner',status:'active',createdAt:'2026-01-01',updatedAt:'2026-01-01',complimentaryAccess:true} as any);
 return {store,service,network,email};
}
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-08T15:00:00Z'));vi.stubEnv('VIDEO_MEETINGS_ENABLED','true');vi.stubEnv('VIDEO_SIGNAL_URL','wss://video.example.invalid/meeting');vi.stubEnv('VIDEO_SIGNING_PRIVATE_KEY',keys.privateKey);vi.stubEnv('VIDEO_PRESENCE_SECRET','synthetic-presence-secret-32-characters');});
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();vi.restoreAllMocks();});
describe('private member chat video planning',()=>{
 it('plans once in the existing private chat and requires recipient acceptance before video entry',async()=>{
  const f=fixture(),input={targetUserId:'bob',requestId:randomUUID(),startsAt:'now'};
  const a=await f.service.planChatVideo('alice',f.network.id,input),b=await f.service.planChatVideo('alice',f.network.id,input);
  expect(a.id).toBe(b.id);expect(b.data.messages).toHaveLength(1);const call=b.videoCalls![0];
  expect(call.ownResponse).toBe('registered');expect(()=>f.service.meetingAccess('bob',f.network.id,call.id)).toThrow(/Teilnahme/);
  const reply=await f.service.respondChatVideo('bob',f.network.id,call.id,{action:'accept'});expect(reply.videoCalls![0].ownResponse).toBe('registered');
  expect(verifyMeetingTicket(f.service.meetingAccess('bob',f.network.id,call.id).token,keys.publicKey,{networkId:f.network.id,eventId:call.id})).toMatchObject({userId:'bob',role:'participant'});
  expect(f.service.meetingAccess('alice',f.network.id,call.id).role).toBe('host');
  await expect(f.service.planChatVideo('alice',f.network.id,{...input,durationMinutes:30})).rejects.toThrow(/anderen Angaben/);
 });
 it('keeps calls out of event lists, dashboard, initiator statistics and unrelated inboxes',async()=>{
  const f=fixture(),before=f.service.operatorNetworkActivity('owner',f.network.id),summary=f.service.adminList('owner').find(n=>n.id===f.network.id)!.activitySummary;
  const chat=await f.service.planChatVideo('alice',f.network.id,{targetUserId:'bob',requestId:randomUUID(),startsAt:'now'}),call=chat.videoCalls![0];
  const after=f.service.operatorNetworkActivity('owner',f.network.id);
  expect(after.items).toEqual(before.items);expect(after.unreadCount).toBe(before.unreadCount);
  expect(f.service.adminList('owner').find(n=>n.id===f.network.id)!.activitySummary).toEqual(summary);
  await f.service.respondChatVideo('bob',f.network.id,call.id,{action:'accept',revision:1});
  expect(f.service.operatorNetworkActivity('owner',f.network.id).items).toEqual(before.items);
  for(const actor of ['alice','bob','outsider','initiator','owner'])expect(f.service.listContent(actor,f.network.id,'event')).toEqual([]);
  for(const actor of ['outsider','initiator','owner']){expect(()=>f.service.thread(actor,f.network.id,chat.id)).toThrow();expect(()=>f.service.meetingAccess(actor,f.network.id,call.id)).toThrow();await expect(f.service.respondChatVideo(actor,f.network.id,call.id,{action:'accept'})).rejects.toThrow();}
  expect(f.service.dashboard('alice',f.network.id).content.events).toBe(0);expect(f.service.eventParticipation('initiator',f.network.id).eventCount).toBe(0);
  expect(f.store.notifications.filter(n=>n.type==='network.video.planned').map(n=>n.userId)).toEqual(['bob']);
  expect(()=>f.service.updateContent('alice',f.network.id,call.id,{status:'archived'})).toThrow(/Mitglieder-Chat/);
  expect(()=>f.service.deleteContent('alice',f.network.id,call.id)).toThrow(/Mitglieder-Chat/);
 });
 it('rejects visitors, other networks, unverified members, self calls and disabled chat',async()=>{
  const f=fixture(),input={targetUserId:'bob',requestId:randomUUID(),startsAt:'now'};
  for(const targetUserId of ['visitor','missing','alice'])await expect(f.service.planChatVideo('alice',f.network.id,{...input,targetUserId})).rejects.toThrow();
  f.store.users.get('bob')!.emailVerifiedAt=null;await expect(f.service.planChatVideo('alice',f.network.id,input)).rejects.toThrow();f.store.users.get('bob')!.emailVerifiedAt='2026-01-01';
  const foreign=f.service.create('owner',{name:'Other',slug:'other-private'});f.service.setAccess('owner',foreign.id,{status:'active'});await expect(f.service.planChatVideo('alice',foreign.id,input)).rejects.toThrow();
  f.network.settings.features={...f.network.settings.features,chat:false};await expect(f.service.planChatVideo('alice',f.network.id,input)).rejects.toThrow();
 });
 it('supports future appointments, creator cancellation, disabled event module and explicit feature gating',async()=>{
  const f=fixture();f.network.settings.features={...f.network.settings.features,events:false};
  const chat=await f.service.planChatVideo('alice',f.network.id,{targetUserId:'bob',requestId:randomUUID(),startsAt:'2026-12-09T15:00:00Z'}),call=chat.videoCalls![0];
  expect(()=>f.service.meetingAccess('alice',f.network.id,call.id)).toThrow(/Teilnahme/);
  await f.service.respondChatVideo('bob',f.network.id,call.id,{action:'accept'});
  expect(()=>f.service.meetingAccess('alice',f.network.id,call.id)).toThrow(/Zeitfenster/);
  await expect(f.service.respondChatVideo('bob',f.network.id,call.id,{action:'cancel'})).rejects.toThrow();
  await f.service.respondChatVideo('alice',f.network.id,call.id,{action:'cancel'});expect(f.store.networkContents.get(call.id)!.data.eventStatus).toBe('cancelled');
  expect(f.store.networkContents.get(call.id)!.data.kind).toBe(PRIVATE_CHAT_VIDEO);
  vi.stubEnv('VIDEO_MEETINGS_ENABLED','false');await expect(f.service.planChatVideo('alice',f.network.id,{targetUserId:'bob',requestId:randomUUID()})).rejects.toThrow(/freigeschaltet/);
 });
});
describe('transactional video appointment negotiation',()=>{
 it('queues topic-specific invitation once, sends only to recipient and preserves a precise deep link',async()=>{
  const f=fixture(),input={targetUserId:'bob',requestId:randomUUID(),startsAt:'2026-12-09T15:00:00Z',topic:'Unser gemeinsames Projekt'};
  const chat=await f.service.planChatVideo('alice',f.network.id,input);await f.service.planChatVideo('alice',f.network.id,input);
  const candidates=f.service.chatVideoMailCandidates();expect(candidates).toHaveLength(1);expect(candidates[0].userId).toBe('bob');
  expect(await f.service.deliverChatVideoMail(candidates[0])).toBe(true);
  expect(f.email.sendNetworkNote).toHaveBeenCalledWith('bob@example.invalid',f.network.name,'Terminvorschlag: Unser gemeinsames Projekt',expect.stringContaining('alice Test'),'Terminvorschlag ansehen',`/portal/netzwerk/private-video/kommunikation?chat=${chat.id}&meeting=${chat.videoCalls![0].id}`);
  f.store.users.get('bob')!.emailVerifiedAt=null;expect(await f.service.deliverChatVideoMail(candidates[0])).toBe(false);
 });
 it('supports repeated counterproposals, resets consent and refuses stale confirmations or outsider access',async()=>{
  const f=fixture(),chat=await f.service.planChatVideo('alice',f.network.id,{targetUserId:'bob',requestId:randomUUID(),startsAt:'2026-12-09T15:00:00Z',topic:'Projekt'}),id=chat.videoCalls![0].id;
  await f.service.respondChatVideo('bob',f.network.id,id,{action:'accept',revision:1});expect(f.service.thread('alice',f.network.id,chat.id).videoCalls![0].confirmed).toBe(true);
  await f.service.respondChatVideo('bob',f.network.id,id,{action:'propose',revision:1,startsAt:'2026-12-10T12:00:00Z',durationMinutes:30});
  const a=f.service.thread('alice',f.network.id,chat.id).videoCalls![0];expect(a).toMatchObject({revision:2,confirmed:false,ownResponse:'pending',otherResponse:'registered',proposedByUserId:'bob'});
  await expect(f.service.respondChatVideo('alice',f.network.id,id,{action:'accept',revision:1})).rejects.toThrow(/inzwischen/);
  await expect(f.service.respondChatVideo('bob',f.network.id,id,{action:'accept',revision:2})).rejects.toThrow(/eigenen/);
  await expect(f.service.respondChatVideo('outsider',f.network.id,id,{action:'propose',revision:2,startsAt:'2026-12-11T12:00:00Z',durationMinutes:30})).rejects.toThrow();
  await f.service.respondChatVideo('alice',f.network.id,id,{action:'decline',revision:2});expect(f.service.eventReminderCandidates()).toEqual([]);
  await f.service.respondChatVideo('alice',f.network.id,id,{action:'propose',revision:2,startsAt:'2026-12-11T12:00:00Z',durationMinutes:45});
  expect(f.service.chatVideoMailCandidates().map(c=>c.userId)).toEqual(['bob']);
  await f.service.respondChatVideo('bob',f.network.id,id,{action:'accept',revision:3});
  const final=f.service.thread('alice',f.network.id,chat.id).videoCalls![0];expect(final).toMatchObject({revision:3,confirmed:true});
  expect(f.service.chatVideoMailCandidates().map(c=>c.userId).sort()).toEqual(['alice','bob']);
  expect(f.store.networkContents.get(id)!.data.scheduleHistory).toHaveLength(2);
 });
 it('emails both confirmed members one hour before and at start, never pending or cancelled calls',async()=>{
  const f=fixture(),chat=await f.service.planChatVideo('alice',f.network.id,{targetUserId:'bob',requestId:randomUUID(),startsAt:'2026-12-08T17:00:00Z',topic:'Zusammenarbeit'}),id=chat.videoCalls![0].id;
  vi.setSystemTime(new Date('2026-12-08T16:00:01Z'));expect(f.service.eventReminderCandidates()).toEqual([]);
  vi.setSystemTime(new Date('2026-12-08T15:10:00Z'));await f.service.respondChatVideo('bob',f.network.id,id,{action:'accept',revision:1});
  vi.setSystemTime(new Date('2026-12-08T16:00:01Z'));const hour=f.service.eventReminderCandidates();expect(hour).toHaveLength(2);expect(hour.every(c=>c.minutesBefore===60)).toBe(true);
  await f.service.deliverEventReminder(hour[0]);expect(f.email.sendNetworkNote).toHaveBeenLastCalledWith(expect.any(String),f.network.name,'In einer Stunde: Zusammenarbeit',expect.stringContaining('In einer Stunde'), 'Meeting ansehen',expect.stringContaining('&meeting='+id));
  vi.setSystemTime(new Date('2026-12-08T17:00:01Z'));const start=f.service.eventReminderCandidates();expect(start).toHaveLength(2);
  await f.service.deliverEventReminder(start[0]);expect(f.email.sendNetworkNote).toHaveBeenLastCalledWith(expect.any(String),f.network.name,'Jetzt beginnt Ihr Online-Meeting: Zusammenarbeit',expect.any(String),'Jetzt teilnehmen',expect.stringContaining('&meeting='+id));
  await f.service.respondChatVideo('alice',f.network.id,id,{action:'cancel',revision:1});expect(f.service.eventReminderCandidates()).toEqual([]);expect(await f.service.deliverEventReminder(start[1])).toBe(false);
 });
 it('does not send an hour reminder when confirmation happened after its due time',async()=>{
  const f=fixture(),chat=await f.service.planChatVideo('alice',f.network.id,{targetUserId:'bob',requestId:randomUUID(),startsAt:'2026-12-08T17:00:00Z'}),id=chat.videoCalls![0].id;
  vi.setSystemTime(new Date('2026-12-08T16:00:02Z'));await f.service.respondChatVideo('bob',f.network.id,id,{action:'accept',revision:1});
  // Neither participant should receive a misleading hour reminder after late confirmation.
  expect(f.service.eventReminderCandidates()).toEqual([]);
 });
});
