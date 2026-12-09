import {describe,it,expect,vi,afterEach} from 'vitest';import {PGlite} from '@electric-sql/pglite';
import {OperationsService} from './operations.service';
async function fixture(){const db=new PGlite(),sql={unsafe:async(q:string,p:any[]=[])=>q.includes('CREATE TABLE')?(await db.exec(q),[]):(await db.query(q,p)).rows};
 const auth={authenticate:(t:string)=>({accountRole:t==='owner'?'platform_admin':'user'})};
 const service=new OperationsService(auth as any,{persistenceReady:()=>true} as any,{formatValidated:true,formatError:null} as any);await service.initialize(sql);
 await db.exec("CREATE TABLE b2b_calendar_invoices(status text);CREATE TABLE b2b_calendar_collections(status text);CREATE TABLE b2b_city_expansions(status text);CREATE TABLE b2b_city_credit_documents(status text);CREATE TABLE un_event_reminder_receipts(status text,updated_at timestamptz);CREATE TABLE b2b_invoices(status text,pdf_base64 text,created_at timestamptz);");return {db,service};}
afterEach(()=>vi.unstubAllEnvs());
describe('operator operations ledger',()=>{
 it('detects review states for city expansion and credit documents without changing them',async()=>{const f=await fixture();try{
  vi.stubEnv('NODE_ENV','test');vi.stubEnv('VIDEO_MEETINGS_ENABLED','false');vi.stubEnv('PORTAL_BACKUPS_ENABLED','false');
  await f.db.exec("INSERT INTO b2b_city_expansions VALUES('review');INSERT INTO b2b_city_credit_documents VALUES('review')");await f.service.scan();
  expect((await f.service.overview('owner')).incidents.some(i=>i.code==='payments'&&!i.resolved_at)).toBe(true);
  expect((await f.db.query('SELECT status FROM b2b_city_expansions')).rows[0]).toEqual({status:'review'});
 }finally{await f.db.close();}});
 it('detects an overdue missing invoice document without touching any booking or sending mail',async()=>{const f=await fixture();try{
  vi.stubEnv('SENDGRID_API_KEY','test');vi.stubEnv('MAIL_FROM_EMAIL','test@example.invalid');vi.stubEnv('VIDEO_MEETINGS_ENABLED','false');
  await f.db.exec("INSERT INTO b2b_invoices VALUES('ready',NULL,now()-interval '1 hour')");await f.service.scan();
  expect((await f.service.overview('owner')).incidents.some(i=>i.code==='invoice_document'&&!i.resolved_at)).toBe(true);
  expect((await f.db.query('SELECT status FROM b2b_invoices')).rows[0]).toEqual({status:'ready'});
 }finally{await f.db.close();}});
 it('keeps a clean system free of invented errors and blocks every ordinary member',async()=>{const f=await fixture();try{
  expect((await f.service.overview('owner')).incidents).toEqual([]);await expect(f.service.overview('member')).rejects.toThrow();
  await expect(f.service.confirm('member','anything',{correction:'Anything fixed',verified:true})).rejects.toThrow();
 }finally{await f.db.close();}});
 it('deduplicates detections, records the actual correction, and starts a new episode on recurrence',async()=>{const f=await fixture();try{
  await f.service.failure('frontend');await f.service.failure('frontend');const first=(await f.service.overview('owner')).incidents[0];expect(first.occurrences).toBe(2);expect(first.resolved_at).toBeNull();
  await expect(f.service.confirm('owner',first.id,{correction:'Fixed display',verified:false})).rejects.toThrow();
  await f.service.confirm('owner',first.id,{correction:'Anzeige nach Korrektur erfolgreich geprüft.',verified:true});
  await f.service.failure('frontend');const next=(await f.service.overview('owner')).incidents;expect(next).toHaveLength(2);expect(next.filter(x=>x.resolved_at)).toHaveLength(1);expect(next.find(x=>x.resolved_at).correction).toContain('erfolgreich geprüft');
 }finally{await f.db.close();}});
 it('needs two healthy checks before confirming recovery and prunes the 30-day log',async()=>{const f=await fixture();try{
  vi.stubEnv('SENDGRID_API_KEY','test');vi.stubEnv('MAIL_FROM_EMAIL','test@example.invalid');vi.stubEnv('VIDEO_MEETINGS_ENABLED','false');vi.stubEnv('PORTAL_BACKUPS_ENABLED','false');
  await f.service.failure('email');await f.service.scan();expect((await f.service.overview('owner')).incidents[0].resolved_at).toBeNull();
  await f.service.scan();expect((await f.service.overview('owner')).incidents[0].verification).toBe('automatic');
  await f.db.exec("UPDATE un_operation_incidents SET resolved_at=now()-interval '31 days',last_seen_at=now()-interval '31 days'");await f.service.scan();expect((await f.db.query('SELECT * FROM un_operation_incidents')).rows).toHaveLength(0);
 }finally{await f.db.close();}});
});
