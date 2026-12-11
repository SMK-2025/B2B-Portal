import {describe,it,expect,vi} from 'vitest';
import {CampaignLedger,CAMPAIGN_CONSENT,campaignCode} from './campaign-ledger';
import {campaignOverview} from './marketing-report';
import {MarketingController} from './marketing.module';
const now=new Date().toISOString();
const visits=[{id:'v',campaign:'linkedin',source:'linkedin',medium:'paid_social',creative:'a',created_at:now,user_id:'new',registration_started_at:now}];
function store(orders:any[]=[]){return {users:new Map([['new',{id:'new',accountRole:'user',createdAt:now,emailVerifiedAt:now}],['old',{id:'old',accountRole:'user',createdAt:'2025-01-01'}]]),networkOrders:new Map(orders.map(o=>[o.id,o]))} as any;}
const order=(id='o')=>({id,kind:'member_annual',orderedByUserId:'new',submittedAt:now,monthlyNetCents:990,grossCents:10000,sepa:{status:'active',mandateId:'m',paymentMethodId:'pm',calendarPlan:{},invoices:[]}});
describe('campaign measurement is separate from billing',()=>{
 it('requires explicit current campaign consent and fixed campaign codes',async()=>{
  const db={unsafe:vi.fn(async(_q:string,_args?:any[])=>[])};const ledger=new CampaignLedger();await ledger.initialize(db);db.unsafe.mockClear();
  expect(await ledger.visit({campaign:'a',source:'linkedin',medium:'paid_social',consent:'old'})).toEqual({token:null});
  expect(campaignCode('mail@example.com')).toBeNull();expect(campaignCode('https://x')).toBeNull();
  const result=await ledger.visit({campaign:'a',source:'linkedin',medium:'paid_social',consent:CAMPAIGN_CONSENT});expect(result.token).toMatch(/^[a-f0-9]{64}$/);
  expect(db.unsafe.mock.calls[0][1]?.[0]).not.toBe(result.token);await ledger.onApplicationShutdown();
 });
 it('never counts a mandate, processing debit, free order or unrelated account as paid',()=>{
  const o=order(),s=store([o,{...order('other'),orderedByUserId:'old'}]);
  const g=campaignOverview(visits,[],s,[]).groups[0];expect(g).toMatchObject({registered:1,booked:1,mandate:1,paid:0,spendCents:null,costPerPaidCents:null});
  expect(campaignOverview(visits,[],s,null).groups[0].paid).toBeNull();
 });
 it('deduplicates multiple networks and repeated payments into one acquired member',()=>{
  const s=store([order(),order('o2')]);const g=campaignOverview(visits,[{campaign:'linkedin',cents:1000}],s,['o','o2']).groups[0];
  expect(g).toMatchObject({paid:1,booked:1,costPerPaidCents:1000});
  s.networkOrders.get('o').sepa.status='review';s.networkOrders.get('o2').sepa.status='review';expect(campaignOverview(visits,[],s,['o','o2']).groups[0].paid).toBe(0);
 });
 it('does not count expansions, orders outside the window or deleted users',()=>{
  const s=store([{...order(),cityExpansion:{}},{...order('later'),submittedAt:new Date(Date.now()+31*86400000).toISOString()}]);expect(campaignOverview(visits,[],s,['o','later']).groups[0].paid).toBe(0);
  s.users.delete('new');expect(campaignOverview(visits,[],s,[]).groups[0].registered).toBe(0);
 });
 it('checks operator access before querying attribution or payment data',async()=>{
  const ledger={read:vi.fn()},calendar={internalQuery:vi.fn()};const c=new MarketingController(ledger as any,{authenticate:()=>({accountRole:'user'})} as any,store(),calendar as any);
  await expect(c.overview('member')).rejects.toThrow();expect(ledger.read).not.toHaveBeenCalled();expect(calendar.internalQuery).not.toHaveBeenCalled();
 });
 it('cannot attribute using a malformed token; SQL limits a valid token to new identity creation',async()=>{
  const db={unsafe:vi.fn(async(_q:string,_args?:any[])=>[])};const ledger=new CampaignLedger();await ledger.initialize(db);db.unsafe.mockClear();await ledger.registered('fake','u',now);expect(db.unsafe).not.toHaveBeenCalled();await ledger.registered('a'.repeat(64),'u',now);expect(db.unsafe.mock.calls[0][0]).toContain('user_id IS NULL');expect(db.unsafe.mock.calls[0][0]).toContain("interval '30 days'");await ledger.onApplicationShutdown();
 });
});
