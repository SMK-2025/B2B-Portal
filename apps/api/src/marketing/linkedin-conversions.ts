import {Injectable,Logger,OnApplicationShutdown,OnModuleInit} from '@nestjs/common';
import {PortalStore} from '../core/portal.store';
import {CalendarLedger} from '../payments/calendar-ledger';
import {LinkedInLedger,LINKEDIN_ACCOUNT,LINKEDIN_CONVERSION,linkedInClick,type LinkedInEvent,type LinkedInVisit} from './linkedin-ledger';

const DAY=86400000;
type PaidCollection={order_id:string;updated_at:string};
/** Only positive, confirmed first membership payments of a new identity qualify. */
export function firstLinkedInPayment(visit:LinkedInVisit,store:PortalStore,collections:PaidCollection[],now=Date.now()){
 const user=visit.user_id&&store.users.get(visit.user_id),start=Date.parse(visit.created_at),registered=Date.parse(visit.registered_at||'');
 if(!user||user.accountRole!=='user'||!user.emailVerifiedAt||Date.parse(user.createdAt)<start||!Number.isFinite(registered)||registered<start||now-start>30*DAY)return null;
 const dates:number[]=[];
 for(const o of store.networkOrders.values()){
  const submitted=Date.parse(o.submittedAt);
  if(o.kind!=='member_annual'||o.cityExpansion||o.orderedByUserId!==user.id||!Number.isFinite(submitted)||submitted<registered||submitted>start+30*DAY||o.sepa?.status==='review')continue;
  if(o.sepa?.calendarPlan){for(const c of collections.filter(c=>c.order_id===o.id))dates.push(Date.parse(c.updated_at));}
  else if(o.sepa){for(const i of o.sepa.invoices)if(i.status==='paid'&&i.amount>0)dates.push(Date.parse(i.paidAt||'')||i.created*1000);}
  else if(o.paymentStatus==='paid'&&(o.grossCents||0)>0&&o.paidAt)dates.push(Date.parse(o.paidAt));
 }
 const first=dates.filter(t=>Number.isFinite(t)&&t>=registered&&t>=start&&t<=start+30*DAY&&t<=now).sort((a,b)=>a-b)[0];
 return first===undefined?null:new Date(first).toISOString();
}
export function linkedInPayload(event:LinkedInEvent){
 const timestamp=Date.parse(event.happened_at);
 if(!linkedInClick(event.click_id)||!Number.isFinite(timestamp)||!/^un-paid-[a-f0-9]{64}$/.test(event.id))throw Error('Invalid conversion');
 // Intentionally no email, name, IP, company, invoice amount or member ID.
 return {conversion:`urn:lla:llaPartnerConversion:${LINKEDIN_CONVERSION}`,conversionHappenedAt:timestamp,eventId:event.id,user:{userIds:[{idType:'LINKEDIN_FIRST_PARTY_ADS_TRACKING_UUID',idValue:event.click_id}]}};
}
@Injectable()
export class LinkedInConversions implements OnModuleInit,OnApplicationShutdown{
 private timer?:ReturnType<typeof setInterval>;private running=false;private verified=false;private logger=new Logger(LinkedInConversions.name);
 private lastCheckedAt?:string;private connection='Noch nicht geprüft';
 constructor(private readonly ledger:LinkedInLedger,private readonly store:PortalStore,private readonly calendar:CalendarLedger){}
 get configured(){return process.env.LINKEDIN_CAPI_ENABLED==='true'&&Boolean(process.env.LINKEDIN_CAPI_TOKEN)&&process.env.LINKEDIN_AD_ACCOUNT_ID===LINKEDIN_ACCOUNT&&process.env.LINKEDIN_PAID_CONVERSION_ID===LINKEDIN_CONVERSION;}
 onModuleInit(){if(process.env.NODE_ENV==='test')return;this.timer=setInterval(()=>void this.tick(),60000);this.timer.unref();}
 onApplicationShutdown(){clearInterval(this.timer);}
 private headers(){return {Authorization:`Bearer ${process.env.LINKEDIN_CAPI_TOKEN}`,'Content-Type':'application/json','Linkedin-Version':'202611','X-Restli-Protocol-Version':'2.0.0'};}
 async checkConnection(){
  this.verified=false;this.lastCheckedAt=new Date().toISOString();
  if(!this.configured){this.connection='Zugang noch nicht vollständig eingerichtet';return;}
  try{const response=await fetch(`https://api.linkedin.com/rest/conversions/${LINKEDIN_CONVERSION}`,{headers:this.headers(),signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!response.ok){this.connection=response.status===401||response.status===403?'LinkedIn-Zugang muss geprüft werden':`LinkedIn derzeit nicht erreichbar (${response.status})`;return;}
   const rule=await response.json();
   this.verified=rule.account===`urn:li:sponsoredAccount:${LINKEDIN_ACCOUNT}`&&rule.conversionMethod==='CONVERSIONS_API'&&rule.type==='PURCHASE'&&rule.enabled===true;
   this.connection=this.verified?'Zugang und Zahlungsconversion bestätigt':'Conversion gehört nicht zum freigegebenen Werbekonto oder ist nicht aktiv';
  }catch{this.connection='LinkedIn-Verbindung momentan nicht erreichbar';}
 }
 async status(){return {...await this.ledger.status(),configured:this.configured,verified:this.verified,connection:this.connection,checkedAt:this.lastCheckedAt,accountId:LINKEDIN_ACCOUNT,conversionId:LINKEDIN_CONVERSION};}
 async tick(){if(this.running||!this.ledger.ready)return;this.running=true;
  try{
   await this.ledger.cleanup();
   if(!this.configured||!this.calendar.ready)return;
   if(!this.verified||!this.lastCheckedAt||Date.now()-Date.parse(this.lastCheckedAt)>3600000)await this.checkConnection();
   if(!this.verified)return;
   const visits=await this.ledger.visits();const ids=[...this.store.networkOrders.values()].filter(o=>o.kind==='member_annual'&&!o.cityExpansion&&visits.some(v=>v.user_id===o.orderedByUserId)).map(o=>o.id);
   const paid=ids.length?await this.calendar.internalQuery("SELECT order_id,updated_at FROM b2b_calendar_collections WHERE status='paid' AND (payload->>'grossCents')::integer>0 AND order_id=ANY($1::text[])",[ids]):[];
   for(const v of visits){const at=firstLinkedInPayment(v,this.store,paid);if(at)await this.ledger.enqueue(v.id,v.user_id!,at);}
   for(let i=0;i<20;i++){
    const event=await this.ledger.claim();if(!event)break;
    if(!this.configured||!await this.ledger.authorized(event))continue;
    let status=0;
    try{const result=await fetch('https://api.linkedin.com/rest/conversionEvents',{method:'POST',headers:this.headers(),body:JSON.stringify(linkedInPayload(event)),signal:AbortSignal.timeout(10000),redirect:'error'});status=result.status;}catch{}
    await this.ledger.finish(event,status);
    if(status===401||status===403){this.verified=false;this.connection='LinkedIn-Zugang muss erneuert oder geprüft werden';break;}
   }
  }catch{this.logger.warn('LinkedIn-Erfolgsmessung wird erneut versucht. Keine Auswirkung auf Mitgliedschaften oder Zahlungen.');}finally{this.running=false;}
 }
}
