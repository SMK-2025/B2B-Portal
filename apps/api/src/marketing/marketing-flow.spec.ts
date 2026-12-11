import {describe,it,expect,vi} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {CampaignLedger,CAMPAIGN_CONSENT} from './campaign-ledger';
import {MarketingController} from './marketing.module';
import {PortalStore} from '../core/portal.store';
import {AuthService} from '../auth/auth.service';
import {EmailService} from '../auth/email.service';
import {CalendarLedger,type CalendarSql} from '../payments/calendar-ledger';

describe('isolated campaign funnel with PostgreSQL-compatible ledger',()=>{
 it('follows new account, verification, booking, mandate and confirmed payment without charging or modifying existing records',async()=>{
  const db=new PGlite(),campaigns=new CampaignLedger(),calendar=new CalendarLedger();
  const adapter=(d:any):CalendarSql=>({unsafe:async(q,p=[])=>q.includes('pg_advisory_xact_lock')?[]:q.startsWith('CREATE')?(await d.exec(q),[]):(await d.query(q,p)).rows,begin:work=>d.transaction((tx:any)=>work(adapter(tx)))});
  try{
   await campaigns.initialize(adapter(db));await calendar.initialize(adapter(db));
   const store=new PortalStore();vi.spyOn(store,'persist').mockResolvedValue();const mail=new EmailService();vi.spyOn(mail,'sendVerification').mockResolvedValue();vi.spyOn(mail,'directLinksEnabled').mockReturnValue(true);
   const auth=new AuthService(store,mail,campaigns);
   const owner=await auth.ensurePlatformAdmin({email:'owner@example.test',password:'Test-Operator-2026!',firstName:'Test',lastName:'Betreiber'});
   const login=await auth.login({email:'owner@example.test',password:'Test-Operator-2026!'}),bearer='Bearer '+login.token;
   const controller=new MarketingController(campaigns,auth,store,calendar);
   const visit=await controller.visit({campaign:'linkedin-national',source:'linkedin',medium:'paid_social',creative:'video',consent:CAMPAIGN_CONSENT});
   await campaigns.started(visit.token);await campaigns.started(visit.token);
   const registered=await auth.register({email:'new@example.test',password:'Test-New-Member-2026!',firstName:'Test',lastName:'Mitglied',campaignToken:visit.token});
   expect((await controller.overview(bearer)).groups[0]).toMatchObject({visits:1,registrationStarted:1,registered:1,verified:0,booked:0,paid:0});
   auth.verifyEmail(registered.verificationToken);const userId=store.userByEmail.get('new@example.test')!;
   const legacy={id:'legacy',kind:'member_annual',orderedByUserId:owner.id,submittedAt:'2025-01-01',paymentStatus:'paid',grossCents:10000};store.networkOrders.set('legacy',legacy as any);
   const snapshot=JSON.stringify(legacy);
   const order={id:'new-order',kind:'member_annual',orderedByUserId:userId,submittedAt:new Date().toISOString(),grossCents:1178,monthlyNetCents:990,sepa:{status:'mandate_pending',calendarPlan:{},invoices:[]}} as any;
   store.networkOrders.set(order.id,order);
   expect((await controller.overview(bearer)).groups[0]).toMatchObject({verified:1,booked:1,mandate:0,paid:0});
   Object.assign(order.sepa,{status:'active',mandateId:'mandate_test',paymentMethodId:'pm_test'});
   const collection=await calendar.collection(order.id,'test',{periodKeys:['test'],grossCents:1178,collectOn:'2026-12-11'});
   await calendar.collectionStatus(collection.id,'processing');expect((await controller.overview(bearer)).groups[0]).toMatchObject({mandate:1,paid:0});
   await calendar.collectionStatus(collection.id,'paid');await calendar.collectionStatus(collection.id,'paid');
   await controller.spend(bearer,{campaign:'linkedin-national',day:new Date().toISOString().slice(0,10),cents:1000});
   expect((await controller.overview(bearer)).groups[0]).toMatchObject({paid:1,costPerPaidCents:1000});
   await calendar.collectionStatus(collection.id,'review');expect((await controller.overview(bearer)).groups[0].paid).toBe(0);
   expect(JSON.stringify(store.networkOrders.get('legacy'))).toBe(snapshot);
   await campaigns.revoke(visit.token);expect((await controller.overview(bearer)).groups[0].registered).toBe(0);
   expect(store.users.has(userId)).toBe(true);expect(store.networkOrders.size).toBe(2);
  }finally{await campaigns.onApplicationShutdown();await calendar.onApplicationShutdown();await db.close();}
 });
});
