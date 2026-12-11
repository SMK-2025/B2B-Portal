import {describe,it,expect} from 'vitest';import {PGlite} from '@electric-sql/pglite';import {randomUUID} from 'node:crypto';
import {UsageLedger,USAGE_VERSION,usageEvent} from './usage-ledger';import {usageReport} from './usage-report';
import {MarketingController} from './marketing.module';
const event=(action='page_view',page='home',area='website')=>({id:randomUUID(),action,page,area,target:'',seconds:0});
describe('privacy-preserving usage measurement',()=>{
 it('protects the operator report before any statistics read',async()=>{let reads=0;const controller=new MarketingController({} as any,{authenticate:()=>({accountRole:'user'})} as any,{} as any,{} as any,{read:async()=>{reads++;}} as any);await expect(controller.usageOverview('member','30')).rejects.toThrow();expect(reads).toBe(0);});
 it('rejects free-text, search terms, private IDs, raw URLs and malformed UUIDs',()=>{
  expect(usageEvent(event())).not.toBeNull();
  for(const v of [{...event(),email:'x@example.test'},{...event(),search:'secret'},{...event(),page:'/portal/private/member'},{...event(),id:'-'.repeat(36)},{...event(),target:'https://example.test'},{...event(),seconds:30},{...event(),area:'website',page:'portal_chat'}])expect(usageEvent(v)).toBeNull();
 });
 it('requires specific consent, deduplicates events, protects private measurement and revokes the full session',async()=>{
  const db=new PGlite(),ledger=new UsageLedger(),adapter={unsafe:async(q:string,p:any[]=[])=>q.startsWith('CREATE')?(await db.exec(q),[]):(await db.query(q,p)).rows};
  try{await ledger.initialize(adapter);const input={source:'linkedin',medium:'social',device:'mobile',landing:'home'};
   expect(await ledger.session(input)).toEqual({token:null});const {token}=await ledger.session({...input,consent:USAGE_VERSION});expect(token).toMatch(/^[a-f0-9]{64}$/);
   const first=event();await ledger.record(token,[first,first],false);await ledger.record(token,[first],false);await ledger.record(token,[event('message_sent','portal_chat','portal')],false);
   let data=(await ledger.read(30))!;expect(data.sessions).toHaveLength(1);expect(data.events.reduce((n,e)=>n+e.count,0)).toBe(1);
   await ledger.record(token,[event('message_sent','portal_chat','portal')],true);await ledger.registered(token,'new',new Date().toISOString());data=(await ledger.read(30))!;expect(data.events).toHaveLength(2);expect(data.sessions[0].user_id).toBe('new');
   await ledger.revoke(token);expect((await ledger.read(30))?.sessions).toHaveLength(0);expect((await ledger.read(30))?.events).toHaveLength(0);
  }finally{await ledger.onApplicationShutdown();await db.close();}
 });
 it('does not inflate page views with clicks or mark active / submitted sessions as abandoned',()=>{
  const now=new Date().toISOString(),old=new Date(Date.now()-40*60000).toISOString();
  const sessions=[{id:'active',source:'direct',device:'desktop',landing:'home',created_at:now},{id:'old',source:'linkedin',device:'mobile',landing:'home',created_at:old},{id:'submitted',source:'linkedin',device:'mobile',landing:'home',created_at:old}];
  const events=[{session_id:'active',area:'website',page:'home',action:'page_view',target:'',count:1,seconds:0,last_at:now},{session_id:'active',area:'website',page:'home',action:'features_click',target:'features',count:5,seconds:0,last_at:now},...sessions.map(s=>({session_id:s.id,area:'onboarding',page:'registration',action:'registration_step_1',target:'',count:1,seconds:0,last_at:s.created_at})),{session_id:'submitted',area:'onboarding',page:'registration',action:'registration_submitted',target:'',count:1,seconds:0,last_at:old}];
  const report=usageReport({sessions,events},{users:new Map(),networkOrders:new Map()} as any,[],30);expect(report.pageViews).toBe(1);expect(report.pages[0].count).toBe(1);expect(report.registration.dropAfterStep1).toBe(1);expect(report.external.demographics).toBe('not_available');
 });
});
