import {BadRequestException,Body,Controller,ForbiddenException,Get,Headers,Module,Post,Query} from '@nestjs/common';
import {AuthModule} from '../auth/auth.module';
import {AuthService} from '../auth/auth.service';
import {PortalStore} from '../core/portal.store';
import {PaymentsModule} from '../payments/payments.module';
import {CalendarLedger} from '../payments/calendar-ledger';
import {CampaignLedger,CampaignStorageModule,campaignCode} from './campaign-ledger';
import {campaignOverview} from './marketing-report';
import {UsageLedger} from './usage-ledger';
import {usageReport} from './usage-report';
import {LinkedInLedger} from './linkedin-ledger';
import {LinkedInConversions} from './linkedin-conversions';
import {MemberLoginLedger} from './member-login-ledger';
import {memberActivityReport} from './member-activity-report';
import {operatorPaymentSummary} from '../payments/operator-payments';

@Controller('marketing')
export class MarketingController{
 constructor(private readonly ledger:CampaignLedger,private readonly auth:AuthService,private readonly store:PortalStore,private readonly calendar:CalendarLedger,private readonly usage?:UsageLedger,private readonly linkedIn?:LinkedInLedger,private readonly conversions?:LinkedInConversions,private readonly memberLogins?:MemberLoginLedger){}
 @Get('members') async members(@Headers('authorization')token:string|undefined,@Query()query:Record<string,string>){
  this.admin(token);const days=[1,7,30].includes(Number(query.days))?Number(query.days):30;
  const logins=await this.memberLogins?.read(days).catch(()=>null)||{ready:false,startedAt:null,counts:[]};
  const orders=[...this.store.networkOrders.values()].filter(o=>o.kind==='member_annual');
  let collections:any[]|null=null;
  if(this.calendar.ready)try{collections=await this.calendar.internalQuery('SELECT order_id,collection_key,status,payload FROM b2b_calendar_collections WHERE order_id=ANY($1::text[])',[orders.map(o=>o.id)]);}catch{}
  const payments=new Map(orders.flatMap(o=>o.sepa?.calendarPlan&&collections===null?[]:[[o.id,operatorPaymentSummary(o,collections?.filter(c=>c.order_id===o.id)||[])]] as Array<[string,ReturnType<typeof operatorPaymentSummary>]>));
  return memberActivityReport(this.store,logins,payments,{...query,days:String(days)});
 }
 @Post('linkedin/visit') linkedInVisit(@Body()body:Record<string,unknown>){return this.linkedIn?.visit(body||{})||{token:null};}
 @Post('linkedin/revoke') async revokeLinkedIn(@Body()body:Record<string,unknown>){await this.linkedIn?.revoke(body?.token);return {received:true};}
 @Get('linkedin/status') async linkedInStatus(@Headers('authorization')token:string|undefined){this.admin(token);return this.conversions?.status()||{ready:false};}
 @Post('linkedin/check') async checkLinkedIn(@Headers('authorization')token:string|undefined){this.admin(token);await this.conversions?.checkConnection();return this.conversions?.status()||{ready:false};}
 @Post('usage/session') session(@Headers('authorization')token:string|undefined,@Body()body:Record<string,unknown>){if(token){try{if(this.auth.authenticate(token).accountRole==='platform_admin')return {token:null};}catch{return {token:null};}}return this.usage?.session(body||{})||{token:null};}
 @Post('usage/events') async events(@Headers('authorization')token:string|undefined,@Body()body:Record<string,unknown>){
  let allowed=false;if(token){const user=this.auth.authenticate(token);if(user.accountRole==='platform_admin')return {received:true};allowed=true;}
  await this.usage?.record(body?.token,body?.events,allowed);return {received:true};
 }
 @Post('usage/revoke') async revokeUsage(@Body()body:Record<string,unknown>){await this.usage?.revoke(body?.token);return {received:true};}
 @Get('usage') async usageOverview(@Headers('authorization')token:string|undefined,@Query('days')raw:string){this.admin(token);const days=[1,7,30].includes(Number(raw))?Number(raw):30;const data=await this.usage?.read(days);if(!data)return {ready:false};
  const orders=[...this.store.networkOrders.values()].filter(o=>o.kind==='member_annual');let paid:string[]|null=null;if(this.calendar.ready)try{paid=(await this.calendar.internalQuery("SELECT DISTINCT order_id FROM b2b_calendar_collections WHERE status='paid' AND (payload->>'grossCents')::integer>0 AND order_id=ANY($1::text[])",[orders.map(o=>o.id)])).map(r=>r.order_id);}catch{}
  return {ready:true,checkedAt:new Date().toISOString(),...usageReport(data,this.store,paid,days)};
 }
 private admin(token:string|undefined){const user=this.auth.authenticate(token);if(user.accountRole!=='platform_admin')throw new ForbiddenException('Nur für den Plattformbetreiber.');return user;}
 @Post('visit') visit(@Body()body:Record<string,unknown>){return this.ledger.visit(body||{});}
 @Post('registration-start') async start(@Body()body:Record<string,unknown>){await this.ledger.started(body?.token);return {received:true};}
 @Post('revoke') async revoke(@Body()body:Record<string,unknown>){await this.ledger.revoke(body?.token);return {received:true};}
 @Get('overview') async overview(@Headers('authorization')token:string|undefined){
  this.admin(token);const data=await this.ledger.read();
  if(!data)return {ready:false,groups:[]};
  const orders=[...this.store.networkOrders.values()].filter(o=>o.kind==='member_annual');
  let paidOrderIds:string[]|null=null;
  if(this.calendar.ready){try{const rows=await this.calendar.internalQuery("SELECT DISTINCT order_id FROM b2b_calendar_collections WHERE status='paid' AND (payload->>'grossCents')::integer>0 AND order_id=ANY($1::text[])",[orders.map(o=>o.id)]);paidOrderIds=rows.map(r=>r.order_id);}catch{}}
  return {ready:true,checkedAt:new Date().toISOString(),...campaignOverview(data.visits,data.spend,this.store,paidOrderIds)};
 }
 @Post('spend') async spend(@Headers('authorization')token:string|undefined,@Body()body:Record<string,unknown>){
  const user=this.admin(token),campaign=campaignCode(body?.campaign),day=String(body?.day||''),cents=Number(body?.cents);
  if(!campaign||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||Date.parse(day)>Date.now()||Date.parse(day)<Date.now()-90*86400000||!Number.isSafeInteger(cents)||cents<0||cents>10000000)throw new BadRequestException('Bitte Kampagnenkennung, gültigen vergangenen Tag und tatsächliche Ausgaben angeben.');
  await this.ledger.spend(campaign,day,cents,user.id);return {saved:true};
 }
}
@Module({imports:[AuthModule,PaymentsModule,CampaignStorageModule],providers:[LinkedInConversions],controllers:[MarketingController]})
export class MarketingModule{}
