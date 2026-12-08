import {Injectable,Logger,OnModuleInit,OnApplicationShutdown,ServiceUnavailableException} from "@nestjs/common";
import {createHash} from "node:crypto";
export interface EventReminderSql {unsafe(query:string,args?:any[]):Promise<any[]>}
export const EVENT_REMINDER_SCHEMA=`CREATE TABLE IF NOT EXISTS un_event_reminder_receipts (
 reminder_key text PRIMARY KEY, status text NOT NULL CHECK(status IN ('claimed','sent','skipped','uncertain')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);`;
/** Durable at-most-once handoff: ambiguous sends must never be retried blindly. */
@Injectable()
export class EventReminderLedger implements OnModuleInit,OnApplicationShutdown {
 private sql?:EventReminderSql;private pool?:import("postgres").Sql;
 private readonly logger=new Logger(EventReminderLedger.name);
 get ready(){return Boolean(this.sql);}
 async onModuleInit(){
  if((process.env.EVENT_AUTOMATION_ENABLED!=="true"&&process.env.PORTAL_NOTICES_ENABLED==='false')||!process.env.DATABASE_URL||process.env.NODE_ENV==="test")return;
  try{
   const {default:postgres}=await import("postgres");this.pool=postgres(process.env.DATABASE_URL,{max:2,connect_timeout:15});
   await this.initialize(this.pool as unknown as EventReminderSql);
  }catch{
   this.sql=undefined;await this.pool?.end({timeout:1}).catch(()=>undefined);this.pool=undefined;
   this.logger.error("Veranstaltungserinnerungen nicht bereit; Versand bleibt gesperrt. Das übrige Portal bleibt verfügbar.");
  }
 }
 async initialize(sql:EventReminderSql){await sql.unsafe(EVENT_REMINDER_SCHEMA);this.sql=sql;}
 async onApplicationShutdown(){await this.pool?.end({timeout:5});}
 private db(){if(!this.sql)throw new ServiceUnavailableException("Erinnerungsversand ist noch nicht bereit.");return this.sql;}
 private key(value:string){return createHash("sha256").update(value).digest("hex");}
 async claim(key:string){return Boolean((await this.db().unsafe("INSERT INTO un_event_reminder_receipts(reminder_key,status) VALUES($1,'claimed') ON CONFLICT DO NOTHING RETURNING reminder_key",[this.key(key)])).length);}
 async finish(key:string,status:"sent"|"skipped"|"uncertain"){
  await this.db().unsafe("UPDATE un_event_reminder_receipts SET status=$2,updated_at=now() WHERE reminder_key=$1 AND status='claimed'",[this.key(key),status]);
 }
}
