import {BadRequestException,Body,Controller,ForbiddenException,Get,Headers,Module,Post} from '@nestjs/common';
import {AuthModule} from '../auth/auth.module';
import {AuthService} from '../auth/auth.service';
import {PortalStore} from '../core/portal.store';
import {PaymentsModule} from '../payments/payments.module';
import {CalendarLedger} from '../payments/calendar-ledger';
import {CampaignLedger,CampaignStorageModule,campaignCode} from './campaign-ledger';
import {campaignOverview} from './marketing-report';

@Controller('marketing')
export class MarketingController{
 constructor(private readonly ledger:CampaignLedger,private readonly auth:AuthService,private readonly store:PortalStore,private readonly calendar:CalendarLedger){}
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
@Module({imports:[AuthModule,PaymentsModule,CampaignStorageModule],controllers:[MarketingController]})
export class MarketingModule{}
