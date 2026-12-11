import {Injectable,Logger,OnApplicationShutdown,OnModuleInit} from '@nestjs/common';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import type {CampaignSql} from './campaign-ledger';

export const LINKEDIN_CONSENT='2026-12-11-linkedin-v1';
export const LINKEDIN_ACCOUNT='562594540';
export const LINKEDIN_CONVERSION='33575313';
export const linkedInClick=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const validToken=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const digest=(v:string)=>createHash('sha256').update(v).digest('hex');
export type LinkedInVisit={id:string;click_id:string;created_at:string;user_id?:string;registered_at?:string};
export type LinkedInEvent={id:string;visit_id:string;happened_at:string;click_id:string;lease:string};
export const LINKEDIN_SCHEMA=`CREATE TABLE IF NOT EXISTS un_linkedin_visits(
id text PRIMARY KEY,click_id text NOT NULL,consent_version text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),user_id text UNIQUE,registered_at timestamptz);
CREATE INDEX IF NOT EXISTS un_linkedin_visits_created ON un_linkedin_visits(created_at);
CREATE TABLE IF NOT EXISTS un_linkedin_events(
id text PRIMARY KEY,visit_id text UNIQUE NOT NULL REFERENCES un_linkedin_visits(id) ON DELETE CASCADE,
happened_at timestamptz NOT NULL,status text NOT NULL DEFAULT 'pending',attempts integer NOT NULL DEFAULT 0,
next_attempt_at timestamptz NOT NULL DEFAULT now(),lease text,lease_until timestamptz,sent_at timestamptz,error_code text);`;

/** Isolated opt-in storage. Never writes to members, orders, Stripe or billing tables. */
@Injectable()
export class LinkedInLedger implements OnModuleInit,OnApplicationShutdown{
 private pool?:import('postgres').Sql;private sql?:CampaignSql;
 private logger=new Logger(LinkedInLedger.name);
 get ready(){return Boolean(this.sql);}
 async onModuleInit(){if(!process.env.DATABASE_URL||process.env.NODE_ENV==='test')return;
  const {default:postgres}=await import('postgres');this.pool=postgres(process.env.DATABASE_URL,{max:2,connect_timeout:10});
  try{await this.initialize(this.pool as unknown as CampaignSql);}catch{this.logger.error('LinkedIn-Erfolgsmessung nicht verfügbar. Portal und Zahlungen bleiben unverändert.');}}
 async initialize(sql:CampaignSql){await sql.unsafe(LINKEDIN_SCHEMA);this.sql=sql;await this.cleanup();}
 async onApplicationShutdown(){this.sql=undefined;await this.pool?.end({timeout:5});}
 async cleanup(){await this.sql?.unsafe("DELETE FROM un_linkedin_visits WHERE created_at<now()-interval '30 days'");await this.sql?.unsafe("UPDATE un_linkedin_events SET status='review',error_code='event_expired',lease=NULL,lease_until=NULL WHERE status='pending' AND happened_at<now()-interval '7 days'");}
 async visit(input:Record<string,unknown>){if(!this.sql||input.consent!==LINKEDIN_CONSENT||!linkedInClick(input.clickId))return {token:null};
  const token=randomBytes(32).toString('hex');await this.sql.unsafe('INSERT INTO un_linkedin_visits(id,click_id,consent_version) VALUES($1,$2,$3)',[digest(token),input.clickId,LINKEDIN_CONSENT]);return {token};}
 async registered(token:unknown,userId:string,createdAt:string){if(!this.sql||!validToken(token))return;
  await this.sql.unsafe("UPDATE un_linkedin_visits SET user_id=$2,registered_at=$3 WHERE id=$1 AND user_id IS NULL AND created_at<=$3::timestamptz AND created_at>=$3::timestamptz-interval '30 days' AND NOT EXISTS(SELECT 1 FROM un_linkedin_visits WHERE user_id=$2)",[digest(token),userId,createdAt]);}
 async revoke(token:unknown){if(this.sql&&validToken(token))await this.sql.unsafe('DELETE FROM un_linkedin_visits WHERE id=$1',[digest(token)]);}
 async visits():Promise<LinkedInVisit[]>{await this.cleanup();return this.sql?this.sql.unsafe("SELECT id,click_id,created_at,user_id,registered_at FROM un_linkedin_visits WHERE user_id IS NOT NULL AND created_at>=now()-interval '30 days'"):[];}
 async enqueue(visitId:string,userId:string,happenedAt:string){
  if(!this.sql)return;
  // One stable, opaque event per new member, including retries and multiple network orders.
  const id='un-paid-'+digest(LINKEDIN_CONVERSION+':'+userId);
  await this.sql.unsafe("INSERT INTO un_linkedin_events(id,visit_id,happened_at) SELECT $1,id,$3 FROM un_linkedin_visits WHERE id=$2 AND user_id=$4 AND created_at>=now()-interval '30 days' AND $3::timestamptz>=registered_at AND $3::timestamptz<=created_at+interval '30 days' AND $3::timestamptz<=now() ON CONFLICT DO NOTHING",[id,visitId,happenedAt,userId]);
 }
 async claim():Promise<LinkedInEvent|undefined>{if(!this.sql)return;
  const lease=randomUUID();return (await this.sql.unsafe(`UPDATE un_linkedin_events e SET lease=$1,lease_until=now()+interval '2 minutes',attempts=attempts+1
WHERE id=(SELECT q.id FROM un_linkedin_events q JOIN un_linkedin_visits v ON v.id=q.visit_id
WHERE q.status='pending' AND q.next_attempt_at<=now() AND (q.lease_until IS NULL OR q.lease_until<now()) AND v.created_at>=now()-interval '30 days' AND q.happened_at>=now()-interval '7 days'
ORDER BY q.happened_at FOR UPDATE OF q SKIP LOCKED LIMIT 1)
RETURNING e.id,e.visit_id,e.happened_at,e.lease,(SELECT click_id FROM un_linkedin_visits WHERE id=e.visit_id) AS click_id`,[lease]))[0];}
 async authorized(event:LinkedInEvent){return Boolean(this.sql&&(await this.sql.unsafe("SELECT e.id FROM un_linkedin_events e JOIN un_linkedin_visits v ON v.id=e.visit_id WHERE e.id=$1 AND e.lease=$2 AND e.status='pending' AND v.consent_version=$3 AND v.created_at>=now()-interval '30 days'",[event.id,event.lease,LINKEDIN_CONSENT])).length);}
 async finish(event:LinkedInEvent,code:number){if(!this.sql)return;
  await this.sql.unsafe(`UPDATE un_linkedin_events SET status=CASE WHEN $3 BETWEEN 200 AND 299 THEN 'sent' WHEN $3 IN(400,404,422) THEN 'review' ELSE 'pending' END,
sent_at=CASE WHEN $3 BETWEEN 200 AND 299 THEN now() ELSE sent_at END,error_code=CASE WHEN $3 BETWEEN 200 AND 299 THEN NULL ELSE 'http_'||$3::text END,
next_attempt_at=now()+interval '15 minutes',lease=NULL,lease_until=NULL WHERE id=$1 AND lease=$2`,[event.id,event.lease,code]);}
 async status(){if(!this.sql)return {ready:false,sent:null,pending:null,review:null};
  await this.cleanup();const r=(await this.sql.unsafe("SELECT count(*) FILTER(WHERE status='sent')::int AS sent,count(*) FILTER(WHERE status='pending')::int AS pending,count(*) FILTER(WHERE status='review')::int AS review FROM un_linkedin_events"))[0];return {ready:true,sent:Number(r?.sent||0),pending:Number(r?.pending||0),review:Number(r?.review||0)};}
}
