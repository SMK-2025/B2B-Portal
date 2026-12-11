import {Injectable,Logger,ConflictException,ServiceUnavailableException,OnModuleInit,OnApplicationShutdown} from "@nestjs/common";
import {createHash,randomUUID} from "node:crypto";
import type {InvoiceData} from "../networks/invoice-document";
import {setCalendarBillingReady} from "./calendar-readiness";
import {CITY_EXPANSION_SCHEMA} from "./city-expansion-schema";
export interface CalendarSql {unsafe(q:string,args?:any[]):Promise<any[]>;begin<T>(work:(tx:CalendarSql)=>Promise<T>):Promise<T>}
export type CalendarInvoiceRow={id:string;order_id:string;period_key:string;number:string;payload:InvoiceData;status:string;pdf_base64?:string;sent_at?:string;mail_started_at?:string;error?:string};
export type CalendarCollectionRow={id:string;order_id:string;collection_key:string;payload:{periodKeys:string[];grossCents:number;collectOn:string};status:string;intent_id?:string;attempted_at?:string;error?:string};
export const CALENDAR_SCHEMA=`CREATE SEQUENCE IF NOT EXISTS b2b_invoice_sequence START 1;
CREATE TABLE IF NOT EXISTS b2b_calendar_invoices(
id text PRIMARY KEY,order_id text NOT NULL,period_key text NOT NULL,number text UNIQUE NOT NULL,
payload jsonb NOT NULL,status text NOT NULL DEFAULT 'ready',pdf_base64 text,sent_at timestamptz,mail_started_at timestamptz,error text,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(order_id,period_key));
CREATE TABLE IF NOT EXISTS b2b_calendar_collections(
id text PRIMARY KEY,order_id text NOT NULL,collection_key text NOT NULL,payload jsonb NOT NULL,
status text NOT NULL DEFAULT 'pending',intent_id text UNIQUE,attempted_at timestamptz,error text,updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(order_id,collection_key));
CREATE TABLE IF NOT EXISTS b2b_city_order_replacements(
order_id text PRIMARY KEY,replacement_order_id text NOT NULL,source_fingerprint text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),CHECK(order_id<>replacement_order_id));`;
@Injectable()
export class CalendarLedger implements OnModuleInit,OnApplicationShutdown {
  private readonly logger=new Logger(CalendarLedger.name);
  private sql?:CalendarSql;private pool?:import("postgres").Sql;
  get ready(){return !!this.sql;}
  async onModuleInit(){
    if(!process.env.DATABASE_URL||process.env.NODE_ENV==="test")return;
    const {default:postgres}=await import("postgres");this.pool=postgres(process.env.DATABASE_URL,{max:2,connect_timeout:15});
    try { await this.initialize(this.pool as unknown as CalendarSql); }
    catch { this.logger.error("Monatsrechnungen sind nicht bereit. Neue SEPA-Buchungen bleiben gesperrt; das übrige Portal bleibt verfügbar."); }
  }
  async initialize(sql:CalendarSql){this.sql=undefined;setCalendarBillingReady(false);await sql.unsafe(CALENDAR_SCHEMA+CITY_EXPANSION_SCHEMA);this.sql=sql;setCalendarBillingReady(true);}
  internalQuery(q:string,args:any[]=[]){return this.db().unsafe(q,args);}
  internalTransaction<T>(work:(tx:CalendarSql)=>Promise<T>){return this.db().begin(work);}
  async onApplicationShutdown(){this.sql=undefined;setCalendarBillingReady(false);await this.pool?.end({timeout:5});}
  private db(){if(!this.sql)throw new ServiceUnavailableException("Monatsrechnungsdienst ist noch nicht bereit.");return this.sql;}
  async invoice(orderId:string,key:string,create:(number:string)=>InvoiceData):Promise<CalendarInvoiceRow>{
    return this.db().begin(async tx=>{
      await tx.unsafe("SELECT pg_advisory_xact_lock(hashtext($1))",["un-calendar-"+orderId]);
      const old=(await tx.unsafe("SELECT * FROM b2b_calendar_invoices WHERE order_id=$1 AND period_key=$2",[orderId,key]))[0];if(old)return old;
      await this.assertNotReplaced(tx,orderId);
      const sequence=(await tx.unsafe("SELECT nextval('b2b_invoice_sequence') AS n"))[0];const number="UN-"+String(sequence.n).padStart(7,"0"),data=create(number);
      if(data.order.id!==orderId||data.calendar?.key!==key)throw Error("Unpassende Monatsrechnung");
      return (await tx.unsafe("INSERT INTO b2b_calendar_invoices(id,order_id,period_key,number,payload) VALUES($1,$2,$3,$4,$5::text::jsonb) RETURNING *",[randomUUID(),orderId,key,number,JSON.stringify(data)]))[0];
    });
  }
  async collection(orderId:string,key:string,payload:CalendarCollectionRow["payload"]):Promise<CalendarCollectionRow>{
    return this.db().begin(async tx=>{
      await tx.unsafe("SELECT pg_advisory_xact_lock(hashtext($1))",["un-calendar-"+orderId]);
      const old=(await tx.unsafe("SELECT * FROM b2b_calendar_collections WHERE order_id=$1 AND collection_key=$2",[orderId,key]))[0];
      if(old){if(old.payload.grossCents!==payload.grossCents||JSON.stringify(old.payload.periodKeys)!==JSON.stringify(payload.periodKeys))throw Error("Abweichender Einzugsbetrag");return old;}
      await this.assertNotReplaced(tx,orderId);
      return (await tx.unsafe("INSERT INTO b2b_calendar_collections(id,order_id,collection_key,payload) VALUES($1,$2,$3,$4::text::jsonb) RETURNING *",[randomUUID(),orderId,key,JSON.stringify(payload)]))[0];
    });
  }
  async invoices(orderId:string):Promise<CalendarInvoiceRow[]>{return this.db().unsafe("SELECT * FROM b2b_calendar_invoices WHERE order_id=$1 ORDER BY period_key",[orderId]);}
  async collections(orderId:string):Promise<CalendarCollectionRow[]>{return this.db().unsafe("SELECT * FROM b2b_calendar_collections WHERE order_id=$1 ORDER BY collection_key",[orderId]);}
  /** Internal read only. The caller must establish account / company ownership
   * before loading annual receipts; never expose raw invoice payloads publicly. */
  async annualInvoicesForExpansion(orderId:string):Promise<Array<{id:string;number:string;payload:InvoiceData|string;status:string}>>{
    return this.db().unsafe("SELECT id,number,payload,status FROM b2b_invoices WHERE order_id=$1 ORDER BY created_at",[orderId]);
  }
  async byIntentOrId(intentId:string,id:string):Promise<CalendarCollectionRow|undefined>{return (await this.db().unsafe("SELECT * FROM b2b_calendar_collections WHERE intent_id=$1 OR id=$2",[intentId,id]))[0];}
  async savePdf(id:string,bytes:Uint8Array){await this.db().unsafe("UPDATE b2b_calendar_invoices SET pdf_base64=$2 WHERE id=$1 AND status='ready'",[id,Buffer.from(bytes).toString("base64")]);}
  async claimMail(id:string){return this.db().begin(async tx=>{
    const row=(await tx.unsafe("SELECT order_id FROM b2b_calendar_invoices WHERE id=$1",[id]))[0];if(!row)return false;
    await tx.unsafe("SELECT pg_advisory_xact_lock(hashtext($1))",["un-calendar-"+row.order_id]);
    if(await this.replacementOrder(row.order_id,tx))return false;
    return !!(await tx.unsafe("UPDATE b2b_calendar_invoices SET status='mailing',mail_started_at=now() WHERE id=$1 AND status='ready' AND pdf_base64 IS NOT NULL RETURNING id",[id])).length;
  });}
  async mailSent(id:string){await this.db().unsafe("UPDATE b2b_calendar_invoices SET status='sent',sent_at=now() WHERE id=$1 AND status='mailing'",[id]);}
  async invoiceReview(id:string,message:string){await this.db().unsafe("UPDATE b2b_calendar_invoices SET status='review',error=$2 WHERE id=$1",[id,message]);}
  async claimIntent(id:string){return this.db().begin(async tx=>{
    const row=(await tx.unsafe("SELECT order_id FROM b2b_calendar_collections WHERE id=$1",[id]))[0];if(!row)return false;
    await tx.unsafe("SELECT pg_advisory_xact_lock(hashtext($1))",["un-calendar-"+row.order_id]);
    if(await this.replacementOrder(row.order_id,tx))return false;
    return !!(await tx.unsafe("UPDATE b2b_calendar_collections SET attempted_at=now(),status='creating',updated_at=now() WHERE id=$1 AND attempted_at IS NULL AND intent_id IS NULL AND status='pending' RETURNING id",[id])).length;
  });}
  async replacementOrder(orderId:string,tx=this.db()):Promise<string|undefined>{
    return (await tx.unsafe("SELECT replacement_order_id FROM b2b_city_order_replacements WHERE order_id=$1",[orderId]))[0]?.replacement_order_id;
  }
  private async assertNotReplaced(tx:CalendarSql,orderId:string){
    if(await this.replacementOrder(orderId,tx))throw new ConflictException("Diese Buchung wurde durch ein neues Stadtnetzwerk-Paket ersetzt. Keine weitere Berechnung auslösen.");
  }
  async billingSnapshot(orderId:string,tx=this.db(),kind:"calendar"|"annual"="calendar"){
    const invoices=kind==="calendar"?await tx.unsafe("SELECT id,period_key,number,payload,status FROM b2b_calendar_invoices WHERE order_id=$1 ORDER BY period_key",[orderId]):await tx.unsafe("SELECT id,number,payload,status FROM b2b_invoices WHERE order_id=$1 ORDER BY id",[orderId]);
    const collections=kind==="calendar"?await tx.unsafe("SELECT id,collection_key,payload,status,intent_id,attempted_at FROM b2b_calendar_collections WHERE order_id=$1 ORDER BY collection_key",[orderId]):[];
    const fingerprint=createHash("sha256").update(JSON.stringify({invoices,collections})).digest("hex");
    return {invoices,collections,fingerprint};
  }
  async billingFingerprint(orderId:string,kind:"calendar"|"annual"="calendar"){return (await this.billingSnapshot(orderId,undefined,kind)).fingerprint;}
  async expansionCanCollect(id:string){return !!(await this.db().unsafe("SELECT id FROM b2b_city_expansions e WHERE id=$1 AND status='accepted' AND NOT EXISTS(SELECT 1 FROM b2b_city_credit_documents c WHERE c.expansion_id=e.id AND c.status<>'sent')",[id])).length;}
  /** Internal cutover primitive. The booking orchestrator must first validate
   * ownership, explicit consent, credit documents and the new active mandate.
   * This transaction races on the SAME lock as mail / intent claims. A started
   * collection wins over replacement; otherwise replacement prevents all new
   * old-order claims. Historical receipts and Stripe references stay intact. */
  async replaceCalendarOrders(replacementOrderId:string,sources:Array<{orderId:string;fingerprint:string}>){
    if(!replacementOrderId||!sources.length||sources.length>100||sources.some(s=>!s.orderId||s.orderId===replacementOrderId||!/^[a-f0-9]{64}$/.test(s.fingerprint))||new Set(sources.map(s=>s.orderId)).size!==sources.length)
      throw new ConflictException("Ungültige Ablösung bestehender Buchungen.");
    return this.db().begin(async tx=>{
      const sorted=sources.slice().sort((a,b)=>a.orderId.localeCompare(b.orderId));
      for(const s of sorted)await tx.unsafe("SELECT pg_advisory_xact_lock(hashtext($1))",["un-calendar-"+s.orderId]);
      for(const s of sorted){
        const old=(await tx.unsafe("SELECT * FROM b2b_city_order_replacements WHERE order_id=$1",[s.orderId]))[0];
        if(old){if(old.replacement_order_id===replacementOrderId&&old.source_fingerprint===s.fingerprint)continue;throw new ConflictException("Eine bestehende Buchung wurde bereits anderweitig erweitert.");}
        const snapshot=await this.billingSnapshot(s.orderId,tx);
        if(snapshot.fingerprint!==s.fingerprint)throw new ConflictException("Der Zahlungsstatus hat sich geändert. Bitte die Erweiterung erneut prüfen.");
        if(snapshot.invoices.some(i=>i.status!=="sent")||snapshot.collections.some(c=>c.status!=="paid"))
          throw new ConflictException("Eine Rechnung oder ein Einzug ist noch nicht abgeschlossen. Es wurde keine Buchung abgelöst.");
        for(const i of snapshot.invoices)if(!snapshot.collections.some(c=>c.payload.periodKeys.includes(i.period_key)))
          throw new ConflictException("Die Zahlung einer Bestandsrechnung ist nicht eindeutig zugeordnet.");
        await tx.unsafe("INSERT INTO b2b_city_order_replacements(order_id,replacement_order_id,source_fingerprint) VALUES($1,$2,$3)",[s.orderId,replacementOrderId,s.fingerprint]);
      }
    });
  }
  async saveIntent(id:string,intentId:string){const rows=await this.db().unsafe("UPDATE b2b_calendar_collections SET intent_id=$2,updated_at=CASE WHEN intent_id IS DISTINCT FROM $2 THEN now() ELSE updated_at END WHERE id=$1 AND (intent_id IS NULL OR intent_id=$2) RETURNING id",[id,intentId]);if(!rows.length)throw Error("Abweichende Zahlungsreferenz");}
  async collectionStatus(id:string,status:string,error?:string){
    if(!["pending","creating","processing","paid","failed","review"].includes(status))throw Error("Invalid collection status");
    await this.db().begin(async tx=>{
      const row=(await tx.unsafe("SELECT order_id FROM b2b_calendar_collections WHERE id=$1",[id]))[0];if(!row)return;
      await tx.unsafe("SELECT pg_advisory_xact_lock(hashtext($1))",["un-calendar-"+row.order_id]);
      // Reconciliation of an unchanged payment is not a new notification.
      await tx.unsafe("UPDATE b2b_calendar_collections SET status=CASE WHEN status='review' THEN 'review' ELSE $2 END,error=$3,updated_at=CASE WHEN status IS DISTINCT FROM (CASE WHEN status='review' THEN 'review' ELSE $2 END) OR error IS DISTINCT FROM $3 THEN now() ELSE updated_at END WHERE id=$1",[id,status,error||null]);
    });
  }
  async document(orderId:string,id:string){const row=(await this.db().unsafe("SELECT number,pdf_base64 FROM b2b_calendar_invoices WHERE order_id=$1 AND id=$2",[orderId,id]))[0];return row?.pdf_base64?{number:row.number,base64:row.pdf_base64}:null;}
}
