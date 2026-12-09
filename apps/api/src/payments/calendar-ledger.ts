import {Injectable,Logger,ServiceUnavailableException,OnModuleInit,OnApplicationShutdown} from "@nestjs/common";
import {randomUUID} from "node:crypto";
import type {InvoiceData} from "../networks/invoice-document";
import {setCalendarBillingReady} from "./calendar-readiness";
export interface CalendarSql {unsafe(q:string,args?:any[]):Promise<any[]>;begin<T>(work:(tx:CalendarSql)=>Promise<T>):Promise<T>}
export type CalendarInvoiceRow={id:string;order_id:string;period_key:string;number:string;payload:InvoiceData;status:string;pdf_base64?:string;sent_at?:string;mail_started_at?:string;error?:string};
export type CalendarCollectionRow={id:string;order_id:string;collection_key:string;payload:{periodKeys:string[];grossCents:number;collectOn:string};status:string;intent_id?:string;attempted_at?:string;error?:string};
export const CALENDAR_SCHEMA=`CREATE SEQUENCE IF NOT EXISTS b2b_invoice_sequence START 1;
CREATE TABLE IF NOT EXISTS b2b_calendar_invoices(
id text PRIMARY KEY,order_id text NOT NULL,period_key text NOT NULL,number text UNIQUE NOT NULL,
payload jsonb NOT NULL,status text NOT NULL DEFAULT 'ready',pdf_base64 text,sent_at timestamptz,mail_started_at timestamptz,error text,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(order_id,period_key));
CREATE TABLE IF NOT EXISTS b2b_calendar_collections(
id text PRIMARY KEY,order_id text NOT NULL,collection_key text NOT NULL,payload jsonb NOT NULL,
status text NOT NULL DEFAULT 'pending',intent_id text UNIQUE,attempted_at timestamptz,error text,updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(order_id,collection_key));`;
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
  async initialize(sql:CalendarSql){this.sql=undefined;setCalendarBillingReady(false);await sql.unsafe(CALENDAR_SCHEMA);this.sql=sql;setCalendarBillingReady(true);}
  async onApplicationShutdown(){this.sql=undefined;setCalendarBillingReady(false);await this.pool?.end({timeout:5});}
  private db(){if(!this.sql)throw new ServiceUnavailableException("Monatsrechnungsdienst ist noch nicht bereit.");return this.sql;}
  async invoice(orderId:string,key:string,create:(number:string)=>InvoiceData):Promise<CalendarInvoiceRow>{
    return this.db().begin(async tx=>{
      await tx.unsafe("SELECT pg_advisory_xact_lock(hashtext($1))",["un-calendar-"+orderId]);
      const old=(await tx.unsafe("SELECT * FROM b2b_calendar_invoices WHERE order_id=$1 AND period_key=$2",[orderId,key]))[0];if(old)return old;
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
      return (await tx.unsafe("INSERT INTO b2b_calendar_collections(id,order_id,collection_key,payload) VALUES($1,$2,$3,$4::text::jsonb) RETURNING *",[randomUUID(),orderId,key,JSON.stringify(payload)]))[0];
    });
  }
  async invoices(orderId:string):Promise<CalendarInvoiceRow[]>{return this.db().unsafe("SELECT * FROM b2b_calendar_invoices WHERE order_id=$1 ORDER BY period_key",[orderId]);}
  async collections(orderId:string):Promise<CalendarCollectionRow[]>{return this.db().unsafe("SELECT * FROM b2b_calendar_collections WHERE order_id=$1 ORDER BY collection_key",[orderId]);}
  async byIntentOrId(intentId:string,id:string):Promise<CalendarCollectionRow|undefined>{return (await this.db().unsafe("SELECT * FROM b2b_calendar_collections WHERE intent_id=$1 OR id=$2",[intentId,id]))[0];}
  async savePdf(id:string,bytes:Uint8Array){await this.db().unsafe("UPDATE b2b_calendar_invoices SET pdf_base64=$2 WHERE id=$1 AND status='ready'",[id,Buffer.from(bytes).toString("base64")]);}
  async claimMail(id:string){return !!(await this.db().unsafe("UPDATE b2b_calendar_invoices SET status='mailing',mail_started_at=now() WHERE id=$1 AND status='ready' AND pdf_base64 IS NOT NULL RETURNING id",[id])).length;}
  async mailSent(id:string){await this.db().unsafe("UPDATE b2b_calendar_invoices SET status='sent',sent_at=now() WHERE id=$1 AND status='mailing'",[id]);}
  async invoiceReview(id:string,message:string){await this.db().unsafe("UPDATE b2b_calendar_invoices SET status='review',error=$2 WHERE id=$1",[id,message]);}
  async claimIntent(id:string){return !!(await this.db().unsafe("UPDATE b2b_calendar_collections SET attempted_at=now(),status='creating',updated_at=now() WHERE id=$1 AND attempted_at IS NULL AND intent_id IS NULL AND status='pending' RETURNING id",[id])).length;}
  async saveIntent(id:string,intentId:string){const rows=await this.db().unsafe("UPDATE b2b_calendar_collections SET intent_id=$2,updated_at=now() WHERE id=$1 AND (intent_id IS NULL OR intent_id=$2) RETURNING id",[id,intentId]);if(!rows.length)throw Error("Abweichende Zahlungsreferenz");}
  async collectionStatus(id:string,status:string,error?:string){
    if(!["pending","creating","processing","paid","failed","review"].includes(status))throw Error("Invalid collection status");
    await this.db().unsafe("UPDATE b2b_calendar_collections SET status=CASE WHEN status='review' THEN 'review' ELSE $2 END,error=$3,updated_at=now() WHERE id=$1",[id,status,error||null]);
  }
  async document(orderId:string,id:string){const row=(await this.db().unsafe("SELECT number,pdf_base64 FROM b2b_calendar_invoices WHERE order_id=$1 AND id=$2",[orderId,id]))[0];return row?.pdf_base64?{number:row.number,base64:row.pdf_base64}:null;}
}
