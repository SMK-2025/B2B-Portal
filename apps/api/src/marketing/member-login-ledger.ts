import {Injectable,Logger,OnApplicationShutdown,OnModuleInit} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import type {CampaignSql} from './campaign-ledger';
export const MEMBER_LOGIN_SCHEMA=`CREATE TABLE IF NOT EXISTS un_member_login_meta(id integer PRIMARY KEY CHECK(id=1),started_at timestamptz NOT NULL DEFAULT now());
INSERT INTO un_member_login_meta(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS un_member_logins(id uuid PRIMARY KEY,user_id text NOT NULL,created_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS un_member_logins_time ON un_member_logins(created_at);
CREATE INDEX IF NOT EXISTS un_member_logins_user_time ON un_member_logins(user_id,created_at);`;
export type LoginReport={ready:boolean;startedAt:string|null;counts:Array<{user_id:string;count:number}>};
@Injectable()
export class MemberLoginLedger implements OnModuleInit,OnApplicationShutdown{
 private pool?:import('postgres').Sql;private sql?:CampaignSql;private timer?:ReturnType<typeof setInterval>;private logger=new Logger(MemberLoginLedger.name);
 async onModuleInit(){if(!process.env.DATABASE_URL||process.env.NODE_ENV==='test')return;const {default:postgres}=await import('postgres');this.pool=postgres(process.env.DATABASE_URL,{max:1,connect_timeout:10,statement_timeout:5000});try{await this.initialize(this.pool as unknown as CampaignSql);}catch{this.logger.warn('Detailliertes Login-Protokoll nicht verfügbar; Anmeldung bleibt unverändert möglich.');}}
 async initialize(sql:CampaignSql){await sql.unsafe(MEMBER_LOGIN_SCHEMA);this.sql=sql;await this.cleanup();this.timer=setInterval(()=>void this.cleanup().catch(()=>{}),3600000);this.timer.unref();}
 private async cleanup(){await this.sql?.unsafe("DELETE FROM un_member_logins WHERE created_at<now()-interval '30 days'");}
 async record(userId:string,at:string){if(this.sql)await this.sql.unsafe('INSERT INTO un_member_logins(id,user_id,created_at) VALUES($1,$2,$3)',[randomUUID(),userId,at]);}
 async read(days:number):Promise<LoginReport>{if(!this.sql)return {ready:false,startedAt:null,counts:[]};await this.cleanup();const meta=(await this.sql.unsafe('SELECT started_at FROM un_member_login_meta WHERE id=1'))[0];return {ready:true,startedAt:meta?new Date(meta.started_at).toISOString():null,counts:await this.sql.unsafe("SELECT user_id,count(*)::int AS count FROM un_member_logins WHERE created_at>=now()-($1::int*interval '1 day') GROUP BY user_id",[days])};}
 async onApplicationShutdown(){clearInterval(this.timer);this.sql=undefined;await this.pool?.end({timeout:5});}
}
