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
  if(process.env.EVENT_AUTOMATION_ENABLED!=="true"||process.env.NODE_ENV==="test")return;
  this.timer=setInterval(()=>void this.tick().catch(()=>this.logger.warn("Veranstaltungsautomatik konnte nicht abgeschlossen werden.")),30_000);this.timer.unref();
 }
 onModuleDestroy(){if(this.timer)clearInterval(this.timer);}
 async tick(now=new Date()){
  if(this.running||process.env.EVENT_AUTOMATION_ENABLED!=="true"||!this.store.homepageReadsSafe())return;
  this.running=true;
  try{
   const generated=this.networks.materializeUpcomingEvents();if(generated)await this.store.persist();
   if(!this.ledger.ready||!process.env.SENDGRID_API_KEY||!process.env.MAIL_FROM_EMAIL)return;
   let processed=0;
   for(const candidate of this.networks.eventReminderCandidates(now)){
    if(!this.store.homepageReadsSafe())break;
    if(!await this.ledger.claim(candidate.key))continue;
    processed++;
    try{
     // Recheck after the durable claim: RSVP or permissions may have changed.
     const sent=await this.networks.deliverEventReminder(candidate,new Date());
     await this.ledger.finish(candidate.key,sent?"sent":"skipped");
    }catch{
     // A provider timeout can mean accepted, so never duplicate automatically.
     await this.ledger.finish(candidate.key,"uncertain");
     this.logger.warn("Eine Veranstaltungserinnerung konnte nicht sicher bestätigt werden; keine doppelte Wiederholung.");
    }
    if(processed>=200)break;
   }
  }finally{this.running=false;}
 }
}
