import {Injectable,Logger,OnModuleInit,OnModuleDestroy} from "@nestjs/common";
import {PortalStore} from "../core/portal.store";
import {NetworksService} from "./networks.service";
import {EventReminderLedger} from "./event-reminder-ledger";
@Injectable()
export class EventAutomationService implements OnModuleInit,OnModuleDestroy {
 private timer?:ReturnType<typeof setInterval>;private running=false;
 private readonly logger=new Logger(EventAutomationService.name);
 constructor(private readonly store:PortalStore,private readonly networks:NetworksService,private readonly ledger:EventReminderLedger){}
 onModuleInit(){
  if((process.env.EVENT_AUTOMATION_ENABLED!=="true"&&process.env.PORTAL_NOTICES_ENABLED==='false')||process.env.NODE_ENV==="test")return;
  this.timer=setInterval(()=>void this.tick().catch(()=>this.logger.warn("Veranstaltungsautomatik konnte nicht abgeschlossen werden.")),30_000);this.timer.unref();
 }
 onModuleDestroy(){if(this.timer)clearInterval(this.timer);}
 async tick(now=new Date()){
  if(this.running||(process.env.EVENT_AUTOMATION_ENABLED!=="true"&&process.env.PORTAL_NOTICES_ENABLED==='false')||!this.store.homepageReadsSafe())return;
  this.running=true;
  try{
   const generated=process.env.EVENT_AUTOMATION_ENABLED==='true'?this.networks.materializeUpcomingEvents():0;if(generated)await this.store.persist();
   if(!this.ledger.ready||!process.env.SENDGRID_API_KEY||!process.env.MAIL_FROM_EMAIL)return;
   // Time-sensitive reminders always precede broad portal announcements.
   const jobs=[
    ...(process.env.EVENT_AUTOMATION_ENABLED==='true'?this.networks.eventReminderCandidates(now):[]).map(c=>({key:c.key,send:()=>this.networks.deliverEventReminder(c,new Date())})),
    ...this.networks.chatVideoMailCandidates(now).map(c=>({key:c.key,send:()=>this.networks.deliverChatVideoMail(c,new Date())})),
    ...this.networks.operatorPostMailCandidates().map(c=>({key:c.key,send:()=>this.networks.deliverOperatorPostMail(c)})),
   ];
   let processed=0;
   for(const job of jobs){
    if(!this.store.homepageReadsSafe()||processed>=200)break;
    if(!await this.ledger.claim(job.key))continue;processed++;
    try{const sent=await job.send();await this.ledger.finish(job.key,sent?'sent':'skipped');}
    catch{await this.ledger.finish(job.key,'uncertain');this.logger.warn('Ein Portal-Mailhinweis konnte nicht sicher bestätigt werden; keine doppelte Wiederholung.');}
   }
  }finally{this.running=false;}
 }
}
