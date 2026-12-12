import {Global,Injectable,Logger,Module,OnModuleInit,OnApplicationShutdown} from '@nestjs/common';
import {createHash,randomBytes} from 'node:crypto';
import {UsageLedger} from './usage-ledger';
import {LinkedInLedger} from './linkedin-ledger';
import {MemberLoginLedger} from './member-login-ledger';

export const CAMPAIGN_CONSENT='2026-12-11-campaign-v1';
export const CAMPAIGN_SCHEMA=`CREATE TABLE IF NOT EXISTS un_campaign_visits(
id text PRIMARY KEY, campaign text NOT NULL, source text NOT NULL, medium text NOT NULL, creative text NOT NULL,
created_at timestamptz NOT NULL DEFAULT now(), consent_version text NOT NULL,
registration_started_at timestamptz,user_id text UNIQUE,registered_at timestamptz);
CREATE INDEX IF NOT EXISTS un_campaign_visits_created ON un_campaign_visits(created_at);
CREATE TABLE IF NOT EXISTS un_campaign_spend(
campaign text NOT NULL,day date NOT NULL,cents integer NOT NULL CHECK(cents>=0),updated_by text NOT NULL,
updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(campaign,day));`;
export type CampaignVisit={id:string;campaign:string;source:string;medium:string;creative:string;created_at:string;registration_started_at?:string;user_id?:string;registered_at?:string};
export type CampaignSql={unsafe(q:string,args?:any[]):Promise<any[]>};
export const campaignCode=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(v)?v:null;
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
const validToken=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);

/** Separate additive tables: no writes to bookings, payments or member records.
 * No names, addresses, IPs, raw URLs, click IDs or user agents are stored here. */
@Injectable()
export class CampaignLedger implements OnModuleInit,OnApplicationShutdown{
 private pool?:import('postgres').Sql; private sql?:CampaignSql;
 private retention?:ReturnType<typeof setInterval>;
 private logger=new Logger(CampaignLedger.name);
 get ready(){return !!this.sql;}
 async onModuleInit(){
  if(!process.env.DATABASE_URL||process.env.NODE_ENV==='test')return;
  const {default:postgres}=await import('postgres');this.pool=postgres(process.env.DATABASE_URL,{max:2,connect_timeout:10});
  try{await this.initialize(this.pool as unknown as CampaignSql);}catch{this.logger.error('Kampagnenmessung nicht verfügbar. Registrierung und Zahlungen bleiben unverändert nutzbar.');}
 }
 async initialize(sql:CampaignSql){await sql.unsafe(CAMPAIGN_SCHEMA);this.sql=sql;await this.cleanup();this.retention=setInterval(()=>void this.cleanup().catch(()=>this.logger.warn('Kampagnen-Aufbewahrung wird erneut geprüft.')),3600000);this.retention.unref();}
 private async cleanup(){await this.sql?.unsafe("DELETE FROM un_campaign_visits WHERE created_at<now()-interval '90 days'");}
 async onApplicationShutdown(){clearInterval(this.retention);this.sql=undefined;await this.pool?.end({timeout:5});}
 async visit(input:Record<string,unknown>){
  const campaign=campaignCode(input.campaign),source=campaignCode(input.source),medium=campaignCode(input.medium),creative=input.creative?campaignCode(input.creative):'';
  if(!this.sql||input.consent!==CAMPAIGN_CONSENT||!campaign||!source||!medium||creative===null)return {token:null};
  const token=randomBytes(32).toString('hex');
  await this.sql.unsafe('INSERT INTO un_campaign_visits(id,campaign,source,medium,creative,consent_version) VALUES($1,$2,$3,$4,$5,$6)',[digest(token),campaign,source,medium,creative,CAMPAIGN_CONSENT]);
  return {token};
 }
 async started(token:unknown){
  if(!this.sql||!validToken(token))return;
  await this.sql.unsafe("UPDATE un_campaign_visits SET registration_started_at=COALESCE(registration_started_at,now()) WHERE id=$1 AND created_at>=now()-interval '30 days'",[digest(token)]);
 }
 async registered(token:unknown,userId:string,createdAt:string){
  if(!this.sql||!validToken(token))return;
  // Only called on NEW identity creation. An existing account never becomes a new member acquisition.
  await this.sql.unsafe("UPDATE un_campaign_visits SET user_id=$2,registered_at=$3 WHERE id=$1 AND user_id IS NULL AND created_at<=$3::timestamptz AND created_at>=$3::timestamptz-interval '30 days' AND NOT EXISTS(SELECT 1 FROM un_campaign_visits WHERE user_id=$2)",[digest(token),userId,createdAt]);
 }
 async revoke(token:unknown){if(this.sql&&validToken(token))await this.sql.unsafe('DELETE FROM un_campaign_visits WHERE id=$1',[digest(token)]);}
 async read(){
  if(!this.sql)return null;
  // Raw attribution expires after 90 days. Reports never imply complete visitor coverage.
  await this.sql.unsafe("DELETE FROM un_campaign_visits WHERE created_at<now()-interval '90 days'");
  const visits=await this.sql.unsafe("SELECT * FROM un_campaign_visits WHERE created_at>=now()-interval '30 days'") as CampaignVisit[];
  const spend=await this.sql.unsafe("SELECT campaign,day,cents FROM un_campaign_spend WHERE day>=(now() AT TIME ZONE 'Europe/Berlin')::date-29 AND day<=(now() AT TIME ZONE 'Europe/Berlin')::date");
  return {visits,spend};
 }
 async spend(campaign:string,day:string,cents:number,userId:string){
  if(!this.sql)throw Error('Kampagnenmessung ist noch nicht verfügbar.');
  await this.sql.unsafe('INSERT INTO un_campaign_spend(campaign,day,cents,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(campaign,day) DO UPDATE SET cents=EXCLUDED.cents,updated_by=EXCLUDED.updated_by,updated_at=now()',[campaign,day,cents,userId]);
 }
}
@Global()
@Module({providers:[CampaignLedger,UsageLedger,LinkedInLedger,MemberLoginLedger],exports:[CampaignLedger,UsageLedger,LinkedInLedger,MemberLoginLedger]})
export class CampaignStorageModule{}
