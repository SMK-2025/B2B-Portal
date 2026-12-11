import {afterEach,describe,it,expect,vi} from 'vitest';
import {firstLinkedInPayment,linkedInPayload,LinkedInConversions} from './linkedin-conversions';
import {LinkedInLedger,LINKEDIN_CONSENT,LINKEDIN_ACCOUNT,LINKEDIN_CONVERSION} from './linkedin-ledger';
const now=Date.now(),iso=(offset=0)=>new Date(now+offset).toISOString();
const visit={id:'v',click_id:'12345678-1234-1234-1234-123456789abc',created_at:iso(-60000),registered_at:iso(-50000),user_id:'new'};
const order=(id='o')=>({id,kind:'member_annual',orderedByUserId:'new',submittedAt:iso(-40000),grossCents:1178,sepa:{status:'active',calendarPlan:{},invoices:[]}});
function store(orders:any[]=[order()]){return {users:new Map([['new',{id:'new',accountRole:'user',createdAt:iso(-50000),emailVerifiedAt:iso(-45000)}]]),networkOrders:new Map(orders.map(o=>[o.id,o]))} as any;}
const event={id:'un-paid-'+'a'.repeat(64),visit_id:'v',click_id:visit.click_id,happened_at:iso(-1000),lease:'lease'};
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe('isolated opt-in LinkedIn conversion',()=>{
 it('does not equate mandate, processing, zero payment or expansion with a first paid member',()=>{
  expect(firstLinkedInPayment(visit,store(),[],now)).toBeNull();
  expect(firstLinkedInPayment(visit,store([{...order(),cityExpansion:{}}]),[{order_id:'o',updated_at:iso(-1000)}],now)).toBeNull();
  expect(firstLinkedInPayment(visit,store([{...order(),sepa:undefined,paymentStatus:'paid',paidAt:iso(-1000),grossCents:0}]),[],now)).toBeNull();
  expect(firstLinkedInPayment(visit,store([{...order(),kind:'other'}]),[{order_id:'o',updated_at:iso(-1000)}],now)).toBeNull();
  expect(firstLinkedInPayment(visit,store([{...order(),sepa:{...order().sepa,status:'review'}}]),[{order_id:'o',updated_at:iso(-1000)}],now)).toBeNull();
 });
 it('accepts earliest positive paid result once across several network bookings',()=>{
  const s=store([order(),order('o2')]);expect(firstLinkedInPayment(visit,s,[{order_id:'o',updated_at:iso(-1000)},{order_id:'o2',updated_at:iso(-2000)}],now)).toBe(iso(-2000));
  expect(JSON.stringify([...s.networkOrders.values()])).toBe(JSON.stringify([order(),order('o2')]));
 });
 it('excludes existing users, unverified accounts, operators, old attribution and future or pre-booking data',()=>{
  for(const patch of [{createdAt:iso(-70000)},{emailVerifiedAt:null},{accountRole:'platform_admin'}]){const s=store();Object.assign(s.users.get('new'),patch);expect(firstLinkedInPayment(visit,s,[{order_id:'o',updated_at:iso(-1000)}],now)).toBeNull();}
  expect(firstLinkedInPayment({...visit,created_at:iso(-31*86400000)},store(),[],now)).toBeNull();
  expect(firstLinkedInPayment(visit,store(),[{order_id:'o',updated_at:iso(1000)}],now)).toBeNull();
  expect(firstLinkedInPayment(visit,store(),[{order_id:'o',updated_at:iso(-55000)}],now)).toBeNull();
 });
 it('sends only an opaque click UUID, fixed conversion, timestamp and stable event ID',()=>{
  const p=linkedInPayload(event);expect(p.conversion).toBe('urn:lla:llaPartnerConversion:33575313');
  expect(Object.keys(p).sort()).toEqual(['conversion','conversionHappenedAt','eventId','user']);expect(Object.keys(p.user)).toEqual(['userIds']);
  expect(p.user.userIds).toEqual([{idType:'LINKEDIN_FIRST_PARTY_ADS_TRACKING_UUID',idValue:visit.click_id}]);
  expect(()=>linkedInPayload({...event,click_id:'private@example.com'})).toThrow();
 });
 it('storage requires separate current consent, hashes browser tokens, and cascades revocation',async()=>{
  const sql={unsafe:vi.fn(async(_q:string,_args?:any[])=>[])};const l=new LinkedInLedger();await l.initialize(sql);sql.unsafe.mockClear();
  expect(await l.visit({clickId:visit.click_id,consent:'internal-only'})).toEqual({token:null});expect(await l.visit({clickId:'private@example.com',consent:LINKEDIN_CONSENT})).toEqual({token:null});expect(sql.unsafe).not.toHaveBeenCalled();
  const {token}=await l.visit({clickId:visit.click_id,consent:LINKEDIN_CONSENT});expect(token).toMatch(/^[a-f0-9]{64}$/);expect(sql.unsafe.mock.calls[0][1]?.[0]).not.toBe(token);
  await l.revoke(token);expect(sql.unsafe.mock.calls[1][0]).toContain('DELETE FROM un_linkedin_visits');
  await l.registered('fake','u',iso());expect(sql.unsafe.mock.calls.length).toBe(2);await l.onApplicationShutdown();
 });
 it('fails closed until enabled with fixed account and conversion, never calls Stripe',async()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);const service=new LinkedInConversions({ready:true,cleanup:vi.fn()} as any,store(),{ready:true} as any);await service.tick();expect(fetch).not.toHaveBeenCalled();
  vi.stubEnv('LINKEDIN_CAPI_ENABLED','true');vi.stubEnv('LINKEDIN_CAPI_TOKEN','test');vi.stubEnv('LINKEDIN_AD_ACCOUNT_ID','wrong');vi.stubEnv('LINKEDIN_PAID_CONVERSION_ID',LINKEDIN_CONVERSION);expect(service.configured).toBe(false);await service.tick();expect(fetch).not.toHaveBeenCalled();
 });
 it('checks account ownership before sending and uses retries with stable payload',async()=>{
  for(const [k,v] of Object.entries({LINKEDIN_CAPI_ENABLED:'true',LINKEDIN_CAPI_TOKEN:'test-only',LINKEDIN_AD_ACCOUNT_ID:LINKEDIN_ACCOUNT,LINKEDIN_PAID_CONVERSION_ID:LINKEDIN_CONVERSION}))vi.stubEnv(k,v);
  const ledger={ready:true,cleanup:vi.fn(),visits:vi.fn(async()=>[visit]),enqueue:vi.fn(),claim:vi.fn().mockResolvedValueOnce(event).mockResolvedValue(undefined),authorized:vi.fn(async()=>true),finish:vi.fn()};
  const calendar={ready:true,internalQuery:vi.fn(async(_q:string,_args?:any[])=>[{order_id:'o',updated_at:iso(-1000)}])};
  const fetch=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({account:'urn:li:sponsoredAccount:'+LINKEDIN_ACCOUNT,conversionMethod:'CONVERSIONS_API',type:'PURCHASE',enabled:true})}).mockResolvedValueOnce({status:201});vi.stubGlobal('fetch',fetch);
  await new LinkedInConversions(ledger as any,store(),calendar as any).tick();expect(fetch).toHaveBeenCalledTimes(2);expect(fetch.mock.calls[1][0]).toBe('https://api.linkedin.com/rest/conversionEvents');expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual(linkedInPayload(event));expect(ledger.finish).toHaveBeenCalledWith(event,201);
  expect(calendar.internalQuery.mock.calls[0][0]).toContain("status='paid'");expect(calendar.internalQuery.mock.calls[0][0]).toContain('grossCents');expect(calendar.internalQuery.mock.calls[0][0]).toMatch(/^SELECT /);
 });
 it('does not upload a revoked event or a conversion from another account',async()=>{
  for(const [k,v] of Object.entries({LINKEDIN_CAPI_ENABLED:'true',LINKEDIN_CAPI_TOKEN:'test-only',LINKEDIN_AD_ACCOUNT_ID:LINKEDIN_ACCOUNT,LINKEDIN_PAID_CONVERSION_ID:LINKEDIN_CONVERSION}))vi.stubEnv(k,v);
  const fetch=vi.fn().mockResolvedValue({ok:true,json:async()=>({account:'urn:li:sponsoredAccount:other',conversionMethod:'CONVERSIONS_API',type:'PURCHASE',enabled:true})});vi.stubGlobal('fetch',fetch);
  const ledger={ready:true,cleanup:vi.fn(),visits:vi.fn()};await new LinkedInConversions(ledger as any,store(),{ready:true} as any).tick();expect(ledger.visits).not.toHaveBeenCalled();expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('checks withdrawal immediately before posting; retryable failures keep the same event ID',async()=>{
  for(const [k,v] of Object.entries({LINKEDIN_CAPI_ENABLED:'true',LINKEDIN_CAPI_TOKEN:'test-only',LINKEDIN_AD_ACCOUNT_ID:LINKEDIN_ACCOUNT,LINKEDIN_PAID_CONVERSION_ID:LINKEDIN_CONVERSION}))vi.stubEnv(k,v);
  const ledger={ready:true,cleanup:vi.fn(),visits:vi.fn(async()=>[visit]),enqueue:vi.fn(),claim:vi.fn().mockResolvedValueOnce(event).mockResolvedValue(undefined),authorized:vi.fn(async()=>false),finish:vi.fn()};
  const fetch=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({account:'urn:li:sponsoredAccount:'+LINKEDIN_ACCOUNT,conversionMethod:'CONVERSIONS_API',type:'PURCHASE',enabled:true})});vi.stubGlobal('fetch',fetch);
  const service=new LinkedInConversions(ledger as any,store(),{ready:true,internalQuery:vi.fn(async()=>[{order_id:'o',updated_at:iso(-1000)}])} as any);await service.tick();expect(fetch).toHaveBeenCalledTimes(1);expect(ledger.finish).not.toHaveBeenCalled();
  ledger.authorized.mockResolvedValue(true);ledger.claim.mockResolvedValueOnce(event).mockResolvedValue(undefined);fetch.mockResolvedValueOnce({status:503});await service.tick();expect(ledger.finish).toHaveBeenCalledWith(event,503);expect(JSON.parse(fetch.mock.calls[1][1].body).eventId).toBe(event.id);
 });
});
