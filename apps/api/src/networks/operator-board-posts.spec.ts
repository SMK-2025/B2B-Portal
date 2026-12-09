import {randomUUID} from 'node:crypto';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {PortalStore} from '../core/portal.store';
import {NetworksService} from './networks.service';
import {EmailService} from '../auth/email.service';
import type {AuthService} from '../auth/auth.service';
import {EventAutomationService} from './event-automation.service';
import type {EventReminderLedger} from './event-reminder-ledger';
function fixture(){
 const store=new PortalStore();for(const id of ['owner','initiator','alice','bob','outsider','visitor','unverified']){store.users.set(id,{id,email:id+'@example.invalid',firstName:id,lastName:'Test',accountRole:id==='owner'?'platform_admin':'user',emailVerifiedAt:id==='unverified'?null:'2026-01-01',createdAt:'2026-01-01'} as any);store.organizations.set(id,{id,legalName:id,displayName:id,role:'both',reviewStatus:'draft',createdAt:'2026-01-01'} as any);}
 const auth={authenticate:(id:string)=>{const u=store.users.get(id);if(!u)throw Error('Unauthorized');return u;}} as unknown as AuthService;
 const email=new EmailService();vi.spyOn(email,'sendNetworkNote').mockResolvedValue();const service=new NetworksService(store,auth,email);
 const networks=['first','second','disabled','inactive'].map(slug=>{const n=service.create('owner',{slug,name:slug});service.setAccess('owner',n.id,{status:'active'});return n;});
 networks[2].settings.features={...networks[2].settings.features,board:false};networks[3].status='trial';
 for(const [index,ids] of [[0,['alice','initiator','visitor','unverified']],[1,['alice','bob']]] as const)for(const id of ids)store.networkMemberships.push({id:`${index}-${id}`,networkId:networks[index].id,userId:id,organizationId:id,role:id==='initiator'?'network_admin':id==='visitor'?'visitor':'partner',status:'active',complimentaryAccess:true,createdAt:'2026-01-01',updatedAt:'2026-01-01'} as any);
 vi.spyOn(store,'persist').mockResolvedValue();return {store,service,email,networks};
}
const input=()=>({title:'Neue Funktionen im Portal',description:'Entdecken Sie die neuen Online-Meetings im Mitglieder-Chat.',allNetworks:true,sendEmail:true});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();});
describe('operator posts and topic-specific mail notices',()=>{
 it('permits network-visible text comments and idempotent emoji reactions, not files, meetings or private chat',async()=>{
  const f=fixture(),body=input(),p=f.service.previewOperatorBoard('owner',body);await f.service.publishOperatorBoard('owner',{...body,requestId:randomUUID(),audienceHash:p.audienceHash});
  const post=[...f.store.networkContents.values()].find(c=>c.networkId===f.networks[0].id)!,n=post.networkId,other=[...f.store.networkContents.values()].find(c=>c.networkId!==n)!;
  for(const payload of [{kind:'meeting',body:'Termin'},{kind:'action',body:'Aufgabe'},{kind:'message',body:'Datei',file:{}},{kind:'reaction',emoji:'invalid',active:true}])expect(()=>f.service.reply('alice',n,post.id,payload)).toThrow();
  expect(()=>f.service.reply('outsider',n,post.id,{kind:'message',body:'No'})).toThrow();expect(()=>f.service.reply('visitor',n,post.id,{kind:'reaction',emoji:'👍',active:true})).toThrow();
  const size=f.store.networkContents.size;f.service.reply('alice',n,post.id,{kind:'message',body:'Vielen Dank! 😀'});
  expect(f.service.thread('initiator',n,post.id).data.messages).toEqual(expect.arrayContaining([expect.objectContaining({kind:'message',body:'Vielen Dank! 😀',userId:'alice'})]));
  for(let i=0;i<2;i++)f.service.reply('alice',n,post.id,{kind:'reaction',emoji:'👍',active:true});
  const view=f.service.thread('alice',n,post.id);expect(view.reactions).toContainEqual({emoji:'👍',count:1,selected:true});expect(view.data).not.toHaveProperty('boardReactions');
  expect(f.service.thread('initiator',n,post.id).reactions).toContainEqual({emoji:'👍',count:1,selected:false});
  f.service.reply('alice',n,post.id,{kind:'reaction',emoji:'❤️',active:true});expect(f.service.thread('alice',n,post.id).reactions).toContainEqual({emoji:'👍',count:0,selected:false});
  f.service.reply('alice',n,post.id,{kind:'reaction',emoji:'❤️',active:false});expect(f.service.thread('alice',n,post.id).reactions!.every(r=>r.count===0)).toBe(true);
  expect(other.data.messages).toBeUndefined();expect(other.data.boardReactions).toBeUndefined();expect(f.store.networkContents.size).toBe(size);expect(f.email.sendNetworkNote).not.toHaveBeenCalled();
  post.data.discussionOpen=false;expect(()=>f.service.reply('alice',n,post.id,{kind:'reaction',emoji:'👍',active:true})).toThrow();
 });
 it('validates uploaded images and binds the exact picture to the publication preview',async()=>{
  const f=fixture(),image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aqusAAAAASUVORK5CYII=',body={...input(),imageUrl:image},preview=f.service.previewOperatorBoard('owner',body);
  await expect(f.service.publishOperatorBoard('owner',{...body,imageUrl:'',requestId:randomUUID(),audienceHash:preview.audienceHash})).rejects.toThrow(/geändert/);
  expect(f.store.networkContents.size).toBe(0);
  for(const imageUrl of ['https://example.invalid/a.jpg','data:image/svg+xml;base64,PHN2Zy8+','data:image/png;base64,SGVsbG8=','data:image/jpeg;base64,'+'A'.repeat(2_000_004)])expect(()=>f.service.previewOperatorBoard('owner',{...input(),imageUrl})).toThrow(/Bild/);
  await f.service.publishOperatorBoard('owner',{...body,requestId:randomUUID(),audienceHash:preview.audienceHash});
  const posts=[...f.store.networkContents.values()];expect(posts).toHaveLength(2);for(const post of posts){expect(post.data.imageUrl).toBe(image);expect(post.data.boardImageIsLogo).toBe(false);}
  expect(f.email.sendNetworkNote).not.toHaveBeenCalled();
 });
 it('shows the same newest published board posts on the dashboard and complete board with correct pictures',async()=>{
  const f=fixture(),image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aqusAAAAASUVORK5CYII=',body={...input(),imageUrl:image},preview=f.service.previewOperatorBoard('owner',body);
  await f.service.publishOperatorBoard('owner',{...body,requestId:randomUUID(),audienceHash:preview.audienceHash});
  const network=f.networks[0],source=[...f.store.networkContents.values()].find(p=>p.networkId===network.id)!;
  for(const [id,type,status,at] of [['ordinary','topic','published','2026-01-02'],['announcement','announcement','published','2026-01-01'],['draft','topic','draft','2099-01-01'],['archived','topic','archived','2099-01-02']] as const)f.store.networkContents.set(id,{...source,id,title:id,type,status,createdAt:at,updatedAt:'2099-01-03',data:{category:'Allgemein'}});
  const dashboard=f.service.dashboard('alice',network.id),board=f.service.listContent('alice',network.id,'noticeboard');
  expect(dashboard.announcements.map(p=>p.id)).toEqual(board.filter(p=>['published','active','completed'].includes(p.status)&&p.visibility==='members').slice(0,6).map(p=>p.id));
  expect(dashboard.announcements.map(p=>p.id)).toEqual([source.id,'ordinary','announcement']);
  for(const item of [dashboard.announcements[0],board.find(p=>p.id===source.id)!,dashboard.recent.find(p=>p.id===source.id)!]){expect(item.data.boardImageUrl).toBe(image);expect(item.data.boardImageIsLogo).toBe(false);expect(item.data).not.toHaveProperty('operatorMailUserIds');expect(item.data).not.toHaveProperty('audienceHash');}
  expect(dashboard.announcements.every(p=>p.networkId===network.id)).toBe(true);
  expect(f.email.sendNetworkNote).not.toHaveBeenCalled();
 });
 it('allows only the platform operator to choose networks, preview or publish',async()=>{
  const f=fixture();for(const id of ['initiator','alice','outsider']){expect(()=>f.service.operatorBoardOverview(id)).toThrow();expect(()=>f.service.previewOperatorBoard(id,input())).toThrow();await expect(f.service.publishOperatorBoard(id,input())).rejects.toThrow();}
 });
 it('publishes separately per eligible network and deduplicates members across networks',async()=>{
  const f=fixture(),body=input(),preview=f.service.previewOperatorBoard('owner',body);expect(preview.networkIds).toHaveLength(2);expect(preview.recipients).toBe(3);
  const requestId=randomUUID(),publish={...body,requestId,networkIds:preview.networkIds,allNetworks:false,audienceHash:preview.audienceHash};
  expect(await f.service.publishOperatorBoard('owner',publish)).toEqual({published:true,networks:2,emailQueued:3});await f.service.publishOperatorBoard('owner',publish);
  const posts=[...f.store.networkContents.values()].filter(p=>p.data.operatorPost);expect(posts).toHaveLength(2);expect(f.email.sendNetworkNote).not.toHaveBeenCalled();expect(f.service.operatorPostMailCandidates()).toHaveLength(3);
  expect(posts[0].data.boardImageIsLogo).toBe(true);expect(posts[0].data.imageUrl).toBe('/images/unternehmer-netzwerke-logo.png');
  const alice=f.service.operatorPostMailCandidates().find(c=>c.userId==='alice')!;await f.service.deliverOperatorPostMail(alice);
  expect(f.email.sendNetworkNote).toHaveBeenCalledWith('alice@example.invalid',expect.any(String),'Neuer Portalbeitrag: Neue Funktionen im Portal',expect.any(String),'Beitrag lesen',expect.stringContaining('/themen?article='+alice.postId));
  expect(()=>f.service.thread('outsider',alice.networkId,alice.postId)).toThrow();expect(()=>f.service.updateContent('initiator',posts[0].networkId,posts[0].id,{title:'Tampered'})).toThrow();
 });
 it('requires an unchanged audience preview and never touches unrelated networks or records on invalid input',async()=>{
  const f=fixture(),body=input(),preview=f.service.previewOperatorBoard('owner',body),before=f.store.networkContents.size;
  f.store.users.get('bob')!.emailVerifiedAt=null;
  await expect(f.service.publishOperatorBoard('owner',{...body,requestId:randomUUID(),audienceHash:preview.audienceHash})).rejects.toThrow(/geändert/);expect(f.store.networkContents.size).toBe(before);
  expect(()=>f.service.previewOperatorBoard('owner',{...body,allNetworks:false,networkIds:[f.networks[2].id]})).toThrow();
 });
 it('never sends when disabled, membership revoked or a post archived; does not blindly duplicate worker handoff',async()=>{
  const f=fixture(),body=input(),preview=f.service.previewOperatorBoard('owner',body);await f.service.publishOperatorBoard('owner',{...body,requestId:randomUUID(),audienceHash:preview.audienceHash});
  const claimKeys=new Set<string>(),ledger={ready:true,claim:vi.fn(async(k:string)=>{if(claimKeys.has(k))return false;claimKeys.add(k);return true;}),finish:vi.fn()} as unknown as EventReminderLedger;
  vi.stubEnv('EVENT_AUTOMATION_ENABLED','false');vi.stubEnv('SENDGRID_API_KEY','synthetic');vi.stubEnv('MAIL_FROM_EMAIL','test@example.invalid');
  const worker=new EventAutomationService(f.store,f.service,ledger);await worker.tick();await worker.tick();expect(f.email.sendNetworkNote).toHaveBeenCalledTimes(3);
  const candidate=f.service.operatorPostMailCandidates()[0];f.store.networkContents.get(candidate.postId)!.status='archived';expect(await f.service.deliverOperatorPostMail(candidate)).toBe(false);
  const second=f.service.operatorPostMailCandidates()[0];f.store.users.get(second.userId)!.emailVerifiedAt=null;expect(await f.service.deliverOperatorPostMail(second)).toBe(false);
  const f2=fixture(),b={...input(),sendEmail:false},p=f2.service.previewOperatorBoard('owner',b);await f2.service.publishOperatorBoard('owner',{...b,requestId:randomUUID(),audienceHash:p.audienceHash});expect(f2.service.operatorPostMailCandidates()).toEqual([]);
 });
});
