import {Injectable,OnModuleInit,OnApplicationShutdown,ForbiddenException,ServiceUnavailableException,BadRequestException} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import {AuthService} from '../auth/auth.service';
import {PortalStore} from '../core/portal.store';
import {AutomaticBillingService} from '../networks/automatic-billing.service';
export const INCIDENTS={
 invoice_document:{title:'Ein älterer Rechnungsbeleg hat noch kein fertiges Dokument.',area:'Rechnungsdokumente',help:'Unter Anmeldungen & Mitgliedsjahre den Beleg und seine Buchungszuordnung prüfen. Der Hinweis bedeutet nicht, dass noch eine Zahlung offen ist. Keine doppelte Rechnung oder ungeprüften Neuversand auslösen.'},
 access:{title:'Eine Anmeldung oder Passwortfunktion konnte nicht ausgeführt werden.',area:'Anmeldung & Zugang',help:'Die betroffene Zugangsfunktion gezielt prüfen. Ein falsch eingegebenes Passwort wird nicht als technische Störung gezählt.'},
 registration:{title:'Eine Registrierung konnte technisch nicht abgeschlossen werden.',area:'Registrierung',help:'Den Registrierungsablauf prüfen. Bestehende Konten nicht neu anlegen oder überschreiben.'},
 chat:{title:'Eine Chatfunktion konnte nicht vollständig ausgeführt werden.',area:'Mitglieder-Chat',help:'Die Nachrichtenfunktion prüfen. Nachrichten nicht ungeprüft mehrfach absenden.'},
 video_call:{title:'Eine Videoverbindung eines Mitglieds wurde technisch unterbrochen.',area:'Videocalls',help:'Verbindung und Videoraum prüfen. Der Server kann erreichbar sein, obwohl eine einzelne Medienverbindung fehlschlägt.'},
 website:{title:'Die öffentliche Website ist momentan nicht erreichbar.',area:'Öffentliche Website',help:'Die Veröffentlichung und die Verbindung zur Website werden erneut geprüft.'},
 database:{title:'Daten können vorübergehend nicht zuverlässig gespeichert werden.',area:'Datenspeicherung',help:'Änderungen nicht mehrfach absenden. Die Verbindung zur Datenbank muss wieder verfügbar sein.'},
 video:{title:'Der Videodienst ist momentan nicht erreichbar.',area:'Videocalls',help:'Der Videodienst und seine Verbindung werden erneut geprüft.'},
 email:{title:'Der E-Mail-Versand ist nicht vollständig eingerichtet.',area:'E-Mails',help:'Die Absender- und Versandkonfiguration muss geprüft werden.'},
 email_delivery:{title:'Bei mindestens einer Erinnerung ist der Versand nicht eindeutig bestätigt.',area:'E-Mails',help:'Den Versandnachweis prüfen. Nicht ungeprüft erneut senden, um doppelte Nachrichten zu vermeiden.'},
 invoices:{title:'Die Erstellung geprüfter Rechnungsdateien ist noch nicht bereit.',area:'Rechnungen',help:'Neue automatische Einzüge bleiben durch die vorhandenen Schutzregeln gesperrt.'},
 payments:{title:'Eine Zahlung oder Rechnung benötigt eine Klärung.',area:'Mitgliedsbeiträge',help:'Den zugehörigen Zahlungsvorgang prüfen. Es wird keine automatische Ersatzabbuchung ausgelöst.'},
 server:{title:'Eine Portalfunktion konnte nicht vollständig ausgeführt werden.',area:'Portalfunktionen',help:'Die betroffene Funktion erneut gezielt prüfen und die Korrektur anschließend dokumentieren.'},
 frontend:{title:'Eine Seite im Mitgliederbereich konnte nicht korrekt angezeigt werden.',area:'Seitendarstellung',help:'Die Darstellung wird nach einer Korrektur erneut geprüft. Es werden keine Seiteninhalte oder Passwörter protokolliert.'},
 backups:{title:'Eine Datensicherung oder Wiederherstellungsprüfung ist überfällig.',area:'Datensicherung',help:'Den Sicherungslauf und die getrennte Wiederherstellungsprüfung prüfen. Letztere benötigt den Betreiber-PC mit seinem geschützten Schlüssel. Eine nur erstellte Datei gilt nicht als geprüfte Wiederherstellung.'},
} as const;
export type IncidentCode=keyof typeof INCIDENTS;
export interface OperationsSql{unsafe(q:string,args?:any[]):Promise<any[]>}
export const OPERATIONS_SCHEMA=`CREATE TABLE IF NOT EXISTS un_operation_incidents(
 id text PRIMARY KEY,code text NOT NULL,detected_at timestamptz NOT NULL DEFAULT now(),last_seen_at timestamptz NOT NULL DEFAULT now(),occurrences integer NOT NULL DEFAULT 1,
 resolved_at timestamptz,correction text,verification text);
 CREATE UNIQUE INDEX IF NOT EXISTS un_operation_one_open ON un_operation_incidents(code) WHERE resolved_at IS NULL;
 CREATE TABLE IF NOT EXISTS un_backup_runs(id text PRIMARY KEY,started_at timestamptz NOT NULL,finished_at timestamptz,status text NOT NULL CHECK(status IN ('running','completed','failed')),bytes bigint,sha256 text,verified_at timestamptz);
`;
@Injectable()
export class OperationsService implements OnModuleInit,OnApplicationShutdown{
 private pool?:import('postgres').Sql;private sql?:OperationsSql;private timer?:ReturnType<typeof setInterval>;private running=false;
 private checkedAt:string|null=null;private checks=new Map<string,{key:string;label:string;state:'ok'|'problem'|'pending';checkedAt:string}>();private healthy=new Map<string,number>();
 constructor(private readonly auth:AuthService,private readonly store:PortalStore,private readonly billing:AutomaticBillingService){}
 async initialize(sql:OperationsSql){await sql.unsafe(OPERATIONS_SCHEMA);this.sql=sql;}
 async onModuleInit(){
  if(!process.env.DATABASE_URL||process.env.NODE_ENV==='test')return;
  try{const {default:postgres}=await import('postgres');this.pool=postgres(process.env.DATABASE_URL,{max:1,connect_timeout:8,idle_timeout:20});await this.initialize(this.pool as unknown as OperationsSql);}catch{/* The monitor never blocks startup or weakens existing billing safeguards. */}
  this.timer=setInterval(()=>{void this.scan();},60000);this.timer.unref();void this.scan();
 }
 async onApplicationShutdown(){if(this.timer)clearInterval(this.timer);await this.pool?.end({timeout:3});}
 private db(){if(!this.sql)throw new ServiceUnavailableException('Die Betriebsübersicht ist gerade nicht verfügbar. Bitte später erneut prüfen.');return this.sql;}
 private owner(token:string|undefined){const u=this.auth.authenticate(token);if(u.accountRole!=='platform_admin')throw new ForbiddenException('Nur der Plattformbetreiber darf die Betriebsübersicht einsehen.');return u;}
 async failure(code:IncidentCode){if(!this.sql||!Object.hasOwn(INCIDENTS,code))return;
  await this.sql.unsafe(`INSERT INTO un_operation_incidents(id,code) VALUES($1,$2) ON CONFLICT(code) WHERE resolved_at IS NULL DO UPDATE SET last_seen_at=now(),occurrences=un_operation_incidents.occurrences+1`,[randomUUID(),code]);
 }
 async resolve(code:IncidentCode,correction:string,verification='automatic'){
  await this.db().unsafe('UPDATE un_operation_incidents SET resolved_at=now(),correction=$2,verification=$3 WHERE code=$1 AND resolved_at IS NULL',[code,correction,verification]);
 }
 async confirm(token:string|undefined,id:string,input:{correction?:unknown;verified?:unknown}){
  this.owner(token);if(typeof input.correction!=='string'||input.correction.trim().length<8||input.correction.length>500||input.verified!==true)throw new BadRequestException('Bitte die tatsächlich geprüfte Korrektur beschreiben und bestätigen.');
  const rows=await this.db().unsafe('UPDATE un_operation_incidents SET resolved_at=now(),correction=$2,verification=$3 WHERE id=$1 AND resolved_at IS NULL RETURNING id',[id,input.correction.trim(),'operator']);
  if(!rows.length)throw new BadRequestException('Der Eintrag ist bereits abgeschlossen oder nicht mehr vorhanden.');return {saved:true};
 }
 private async result(code:IncidentCode,ok:boolean){
  this.checks.set(code,{key:code,label:INCIDENTS[code].area,state:ok?'ok':'problem',checkedAt:new Date().toISOString()});
  this.healthy.set(code,ok?(this.healthy.get(code)||0)+1:0);
  if(!ok)await this.failure(code);else if((this.healthy.get(code)||0)>=2)await this.resolve(code,'Zwei aufeinanderfolgende automatische Prüfungen waren erfolgreich.');
 }
 async scan(){
  if(this.running)return;this.running=true;
  try{
   if(!this.sql&&this.pool)await this.initialize(this.pool as unknown as OperationsSql);
   if(!this.sql)return;
   await this.result('database',this.store.persistenceReady());
   await this.result('email',Boolean(process.env.SENDGRID_API_KEY&&process.env.MAIL_FROM_EMAIL));
   // Invoice validation intentionally starts after startup; do not report the normal warm-up as a defect.
   if(this.billing.formatValidated||this.billing.formatError)await this.result('invoices',this.billing.formatValidated);
   else this.checks.set('invoices',{key:'invoices',label:'Rechnungen',state:'pending',checkedAt:new Date().toISOString()});
   if(process.env.VIDEO_MEETINGS_ENABLED==='true'&&process.env.VIDEO_SIGNAL_URL){
    let ok=false;try{const url=new URL(process.env.VIDEO_SIGNAL_URL);url.protocol='https:';url.pathname='/health';url.search='';url.hash='';const response=await fetch(url,{signal:AbortSignal.timeout(7000),redirect:'error'});ok=response.ok&&(await response.json()).status==='ready';}catch{}
    await this.result('video',ok);
   }
   if(process.env.NODE_ENV==='production'){
    let ok=false;try{const response=await fetch('https://unternehmer-netzwerke.de/',{signal:AbortSignal.timeout(7000),redirect:'error'});ok=response.ok&&(await response.text()).includes('unternehmer-netzwerke.de');}catch{}
    await this.result('website',ok);
   }
   const review=await this.db().unsafe("SELECT (SELECT count(*) FROM b2b_calendar_invoices WHERE status='review')+(SELECT count(*) FROM b2b_calendar_collections WHERE status IN ('review','failed'))+(SELECT count(*) FROM b2b_city_expansions WHERE status='review')+(SELECT count(*) FROM b2b_city_credit_documents WHERE status='review')+(SELECT count(*) FROM b2b_invoices WHERE status='review') AS count");
   const orderProblem=[...(this.store.networkOrders?.values()||[])].some(o=>o.sepa&&(o.sepa.status==='review'||o.sepa.status==='payment_failed'||!!o.sepa.lastSyncError||!!o.sepa.error));
   await this.result('payments',Number(review[0]?.count||0)===0&&!orderProblem);
   const documents=await this.db().unsafe("SELECT count(*) AS count FROM b2b_invoices WHERE status='ready' AND pdf_base64 IS NULL AND created_at<now()-interval '15 minutes'");
   await this.result('invoice_document',Number(documents[0]?.count||0)===0);
   const mail=await this.db().unsafe("SELECT count(*) AS count FROM un_event_reminder_receipts WHERE status='uncertain' AND updated_at>now()-interval '30 days'");
   await this.result('email_delivery',Number(mail[0]?.count||0)===0);
   if(process.env.PORTAL_BACKUPS_ENABLED==='true'){
    const last=await this.db().unsafe("SELECT finished_at FROM un_backup_runs WHERE status='completed' ORDER BY finished_at DESC LIMIT 1");
    const verified=await this.db().unsafe("SELECT verified_at FROM un_backup_runs WHERE status='completed' AND verified_at IS NOT NULL ORDER BY verified_at DESC LIMIT 1");
    await this.result('backups',Boolean(last[0]&&Date.now()-Date.parse(last[0].finished_at)<8*3600000&&verified[0]&&Date.now()-Date.parse(verified[0].verified_at)<30*3600000));
   }
   await this.db().unsafe("DELETE FROM un_operation_incidents WHERE coalesce(resolved_at,last_seen_at)<now()-interval '30 days'");
   await this.db().unsafe("DELETE FROM un_backup_runs WHERE started_at<now()-interval '30 days'");
   this.checkedAt=new Date().toISOString();
  }catch{this.checks.set('database',{key:'database',label:'Datenspeicherung',state:'problem',checkedAt:new Date().toISOString()});}
  finally{this.running=false;}
 }
 async overview(token:string|undefined){
  this.owner(token);const incidents=await this.db().unsafe("SELECT * FROM un_operation_incidents WHERE coalesce(resolved_at,last_seen_at)>=now()-interval '30 days' ORDER BY (resolved_at IS NULL) DESC,last_seen_at DESC LIMIT 500");
  const backups=await this.db().unsafe('SELECT id,started_at,finished_at,status,bytes,verified_at FROM un_backup_runs ORDER BY started_at DESC LIMIT 24');
  return {checkedAt:this.checkedAt,checks:[...this.checks.values()],backupsEnabled:process.env.PORTAL_BACKUPS_ENABLED==='true',backupRetentionDays:3,incidentRetentionDays:30,backups,
   incidents:incidents.filter(r=>Object.hasOwn(INCIDENTS,r.code)).map(r=>({...r,...INCIDENTS[r.code as IncidentCode]}))};
 }
}
