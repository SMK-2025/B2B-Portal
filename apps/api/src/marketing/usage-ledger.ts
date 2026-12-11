import {Injectable,Logger,OnModuleInit,OnApplicationShutdown} from '@nestjs/common';
import {createHash,randomBytes} from 'node:crypto';
import contract from './usage-events.json';
import {CITY_NETWORKS} from '../networks/city-networks';
import type {CampaignSql} from './campaign-ledger';
export const USAGE_VERSION=contract.version;
export const USAGE_SCHEMA=`CREATE TABLE IF NOT EXISTS un_usage_sessions(
id text PRIMARY KEY,created_at timestamptz NOT NULL DEFAULT now(),source text NOT NULL,medium text NOT NULL,device text NOT NULL,landing text NOT NULL,consent text NOT NULL,
user_id text UNIQUE,registered_at timestamptz);
CREATE TABLE IF NOT EXISTS un_usage_events(
id uuid PRIMARY KEY,session_id text NOT NULL REFERENCES un_usage_sessions(id) ON DELETE CASCADE,
created_at timestamptz NOT NULL DEFAULT now(),area text NOT NULL,page text NOT NULL,action text NOT NULL,target text NOT NULL DEFAULT '',seconds integer NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS un_usage_events_time ON un_usage_events(created_at);
CREATE INDEX IF NOT EXISTS un_usage_events_session ON un_usage_events(session_id);`;
export const usagePage=(v:unknown)=>typeof v==='string'&&(contract.pages.includes(v)||CITY_NETWORKS.some(c=>'city:'+c.key===v))?v:null;
const hash=(token:string)=>createHash('sha256').update(token).digest('hex');
const validToken=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function usageEvent(v:any){
 if(!v||typeof v!=='object'||Object.keys(v).some(k=>!['id','area','page','action','target','seconds'].includes(k))||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v.id||'')||!['website','onboarding','portal'].includes(v.area)||!usagePage(v.page)||!contract.actions.includes(v.action))return null;
 const target=v.target||'';if(target!==''&&!usagePage(target))return null;
 const seconds=v.seconds??0;if(!Number.isInteger(seconds)||seconds<0||seconds>30||v.action!=='engagement'&&seconds!==0)return null;
 if(v.area==='portal'&&!v.page.startsWith('portal_')||v.area!=='portal'&&v.page.startsWith('portal_'))return null;
 return {id:v.id,area:v.area,page:v.page,action:v.action,target,seconds};
}
@Injectable()
export class UsageLedger implements OnModuleInit,OnApplicationShutdown{
 private pool?:import('postgres').Sql;private sql?:CampaignSql;private timer?:ReturnType<typeof setInterval>;private logger=new Logger(UsageLedger.name);
 get ready(){return !!this.sql;}
 async onModuleInit(){if(!process.env.DATABASE_URL||process.env.NODE_ENV==='test')return;const {default:postgres}=await import('postgres');this.pool=postgres(process.env.DATABASE_URL,{max:2,connect_timeout:10,statement_timeout:5000});try{await this.initialize(this.pool as unknown as CampaignSql);}catch{this.logger.error('Nutzungsstatistik nicht verfügbar; das Portal bleibt uneingeschränkt nutzbar.');}}
 async initialize(sql:CampaignSql){await sql.unsafe(USAGE_SCHEMA);this.sql=sql;await this.cleanup();this.timer=setInterval(()=>void this.cleanup().catch(()=>{}),3600000);this.timer.unref();}
 private async cleanup(){await this.sql?.unsafe("DELETE FROM un_usage_sessions WHERE created_at<now()-interval '30 days'");}
 async onApplicationShutdown(){clearInterval(this.timer);this.sql=undefined;await this.pool?.end({timeout:5});}
 async session(b:Record<string,unknown>){
  if(!this.sql||b.consent!==USAGE_VERSION||!contract.sources.includes(String(b.source))||!contract.media.includes(String(b.medium))||!contract.devices.includes(String(b.device))||!usagePage(b.landing))return {token:null};
  const token=randomBytes(32).toString('hex');await this.sql.unsafe('INSERT INTO un_usage_sessions(id,source,medium,device,landing,consent) VALUES($1,$2,$3,$4,$5,$6)',[hash(token),b.source,b.medium,b.device,b.landing,USAGE_VERSION]);return {token};
 }
 async record(token:unknown,events:unknown,portalAllowed:boolean){
  if(!this.sql||!validToken(token)||!Array.isArray(events)||!events.length||events.length>20)return;
  const checked=events.map(usageEvent);if(checked.some(v=>!v)||checked.some(v=>v!.area==='portal'&&!portalAllowed))return;
  // Limit each short-lived session, including synthetic or replayed public events.
  await this.sql.unsafe(`INSERT INTO un_usage_events(id,session_id,area,page,action,target,seconds)
SELECT x.id::uuid,s.id,x.area,x.page,x.action,x.target,x.seconds FROM un_usage_sessions s,
jsonb_to_recordset($2::text::jsonb) AS x(id text,area text,page text,action text,target text,seconds integer)
WHERE s.id=$1 AND s.created_at>=now()-interval '24 hours' AND (SELECT count(*) FROM un_usage_events WHERE session_id=s.id)<1000
ON CONFLICT(id) DO NOTHING`,[hash(token),JSON.stringify(checked)]);
 }
 async registered(token:unknown,userId:string,createdAt:string){if(this.sql&&validToken(token))await this.sql.unsafe("UPDATE un_usage_sessions SET user_id=$2,registered_at=$3 WHERE id=$1 AND user_id IS NULL AND created_at<=$3::timestamptz AND created_at>=$3::timestamptz-interval '24 hours' AND NOT EXISTS(SELECT 1 FROM un_usage_sessions WHERE user_id=$2)",[hash(token),userId,createdAt]);}
 async revoke(token:unknown){if(this.sql&&validToken(token))await this.sql.unsafe('DELETE FROM un_usage_sessions WHERE id=$1',[hash(token)]);}
 async read(days:number){if(!this.sql)return null;await this.cleanup();
  const sessions=await this.sql.unsafe("SELECT * FROM un_usage_sessions WHERE created_at>=now()-($1::int*interval '1 day')",[days]);
  const events=await this.sql.unsafe("SELECT e.session_id,e.area,e.page,e.action,e.target,count(*)::int AS count,sum(e.seconds)::int AS seconds,max(e.created_at) AS last_at FROM un_usage_events e JOIN un_usage_sessions s ON s.id=e.session_id WHERE s.created_at>=now()-($1::int*interval '1 day') GROUP BY e.session_id,e.area,e.page,e.action,e.target",[days]);
  return {sessions,events};
 }
}
