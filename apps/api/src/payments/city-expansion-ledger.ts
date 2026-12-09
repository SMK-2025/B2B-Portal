import {ConflictException,Injectable} from "@nestjs/common";
import {randomUUID} from "node:crypto";
import type {NetworkOrderRecord,OrganizationRecord} from "../core/domain";
import type {InvoiceData} from "../networks/invoice-document";
import type {ExpansionQuote} from "./expansion-credit";
import {CalendarLedger} from "./calendar-ledger";
export type ExpansionPayload={quote:ExpansionQuote;order:NetworkOrderRecord;sourceMembershipId:string;companyId:string;sources:Array<{orderId:string;kind:"calendar"|"annual";fingerprint:string}>;anchor:{membershipId:string;networkId:string;organizationId:string;organization?:OrganizationRecord}};
export type ExpansionRow={id:string;account_id:string;company_id:string;request_key:string;request_hash:string;payload:ExpansionPayload;status:"prepared"|"accepted"|"review"|"expired";created_at:string};
export type CreditRow={id:string;expansion_id:string;number:string;payload:InvoiceData;pdf_base64?:string;status:string;source_invoice_id:string;mail_started_at?:string};
@Injectable()
export class CityExpansionLedger{
 constructor(private ledger:CalendarLedger){}
 async get(id:string):Promise<ExpansionRow|undefined>{return (await this.ledger.internalQuery("SELECT * FROM b2b_city_expansions WHERE id=$1",[id]))[0];}
 async account(id:string):Promise<ExpansionRow[]>{return this.ledger.internalQuery("SELECT * FROM b2b_city_expansions WHERE account_id=$1 ORDER BY created_at DESC LIMIT 100",[id]);}
 async request(account:string,key:string):Promise<ExpansionRow|undefined>{return (await this.ledger.internalQuery("SELECT * FROM b2b_city_expansions WHERE account_id=$1 AND request_key=$2",[account,key]))[0];}
 async pending():Promise<ExpansionRow[]>{return this.ledger.internalQuery("SELECT * FROM b2b_city_expansions WHERE status IN ('prepared','accepted') ORDER BY created_at,id");}
 async reserve(payload:ExpansionPayload,key:string,hash:string){return this.ledger.internalTransaction(async tx=>{
  const account=payload.order.orderedByUserId;await tx.unsafe("SELECT pg_advisory_xact_lock(hashtext($1))",["city-account-"+account+":"+payload.companyId]);
  const old=(await tx.unsafe("SELECT * FROM b2b_city_expansions WHERE account_id=$1 AND request_key=$2",[account,key]))[0];
  if(old){if(old.request_hash!==hash)throw new ConflictException("Dieser Buchungsschlüssel wurde bereits mit anderen Angaben verwendet.");return old as ExpansionRow;}
  if((await tx.unsafe("SELECT id FROM b2b_city_expansions WHERE account_id=$1 AND company_id=$2 AND status='prepared'",[account,payload.companyId])).length)throw new ConflictException("Bitte die bereits begonnene SEPA-Buchung abschließen, bevor du erneut buchst.");
  return (await tx.unsafe("INSERT INTO b2b_city_expansions(id,account_id,company_id,request_key,request_hash,payload) VALUES($1,$2,$3,$4,$5,$6::text::jsonb) RETURNING *",[payload.order.id,account,payload.companyId,key,hash,JSON.stringify(payload)]))[0] as ExpansionRow;
 });}
 async credit(id:string,sourceInvoiceId:string,create:(number:string)=>InvoiceData):Promise<CreditRow>{return this.ledger.internalTransaction(async tx=>{
  await tx.unsafe("SELECT pg_advisory_xact_lock(hashtext($1))",["city-credit-"+id]);
  const old=(await tx.unsafe("SELECT * FROM b2b_city_credit_documents WHERE expansion_id=$1 AND source_invoice_id=$2",[id,sourceInvoiceId]))[0];if(old)return old;
  const n=(await tx.unsafe("SELECT nextval('b2b_invoice_sequence') AS n"))[0];const number="UN-K-"+String(n.n).padStart(7,"0"),data=create(number);
  return (await tx.unsafe("INSERT INTO b2b_city_credit_documents(id,expansion_id,source_invoice_id,number,payload) VALUES($1,$2,$3,$4,$5::text::jsonb) RETURNING *",[randomUUID(),id,sourceInvoiceId,number,JSON.stringify(data)]))[0];
 });}
 credits(id:string):Promise<CreditRow[]>{return this.ledger.internalQuery("SELECT * FROM b2b_city_credit_documents WHERE expansion_id=$1 ORDER BY number",[id]);}
 async saveCreditPdf(id:string,bytes:Uint8Array){await this.ledger.internalQuery("UPDATE b2b_city_credit_documents SET pdf_base64=$2 WHERE id=$1 AND status='prepared'",[id,Buffer.from(bytes).toString("base64")]);}
 async commit(id:string,payload:ExpansionPayload,validateSource:()=>void){return this.ledger.internalTransaction(async tx=>{
  await tx.unsafe("SELECT pg_advisory_xact_lock(6620427)");
  const receipt=(await tx.unsafe("SELECT * FROM b2b_city_expansions WHERE id=$1 FOR UPDATE",[id]))[0] as ExpansionRow;
  if(!receipt)throw new ConflictException("Buchung nicht gefunden.");if(receipt.status==="accepted")return receipt;
  if(receipt.status!=="prepared"||receipt.account_id!==payload.order.orderedByUserId||receipt.request_hash!==payload.order.cityExpansion?.requestHash)throw new ConflictException("Buchung kann nicht aktiviert werden.");
  const sources=payload.sources.slice().sort((a,b)=>a.orderId.localeCompare(b.orderId));
  for(const s of sources)await tx.unsafe("SELECT pg_advisory_xact_lock(hashtext($1))",["un-calendar-"+s.orderId]);
  for(const s of sources){
   if(await this.ledger.replacementOrder(s.orderId,tx))throw new ConflictException("Eine Bestandsbuchung wurde bereits anderweitig erweitert.");
   const snapshot=await this.ledger.billingSnapshot(s.orderId,tx,s.kind);
   if(snapshot.fingerprint!==s.fingerprint||snapshot.invoices.some(i=>i.status!=="sent")||snapshot.collections.some(c=>c.status!=="paid"))throw new ConflictException("Der Rechnungs- oder Einzugsstatus hat sich geändert. Vor der Aktivierung prüfen.");
   if(s.kind==="calendar"&&snapshot.invoices.some(i=>!snapshot.collections.some(c=>c.payload.periodKeys.includes(i.period_key))))throw new ConflictException("Ein Zahlungseingang ist nicht eindeutig.");
  }
  const credits=await tx.unsafe("SELECT * FROM b2b_city_credit_documents WHERE expansion_id=$1",[id]);
  if(credits.length!==payload.quote.credits.length||credits.some(c=>!c.pdf_base64||c.status!=="prepared"))throw new ConflictException("Die Rechnungskorrekturen sind noch nicht vollständig validiert.");
  validateSource();
  for(const s of sources)await tx.unsafe("INSERT INTO b2b_city_order_replacements(order_id,replacement_order_id,source_fingerprint) VALUES($1,$2,$3)",[s.orderId,id,s.fingerprint]);
  await tx.unsafe("UPDATE b2b_city_credit_documents SET status='ready' WHERE expansion_id=$1 AND status='prepared'",[id]);
  return (await tx.unsafe("UPDATE b2b_city_expansions SET status='accepted',payload=$2::text::jsonb,updated_at=now() WHERE id=$1 RETURNING *",[id,JSON.stringify(payload)]))[0] as ExpansionRow;
 });}
 async state(id:string,state:"review"|"expired"){await this.ledger.internalQuery("UPDATE b2b_city_expansions SET status=$2,updated_at=now() WHERE id=$1 AND status='prepared'",[id,state]);}
 async claimMail(id:string){return !!(await this.ledger.internalQuery("UPDATE b2b_city_credit_documents c SET status='mailing',mail_started_at=now() WHERE id=$1 AND status='ready' AND EXISTS(SELECT 1 FROM b2b_city_expansions e WHERE e.id=c.expansion_id AND e.status='accepted') RETURNING id",[id])).length;}
 async sent(id:string){await this.ledger.internalQuery("UPDATE b2b_city_credit_documents SET status='sent' WHERE id=$1 AND status='mailing'",[id]);}
 async mailReview(id:string){await this.ledger.internalQuery("UPDATE b2b_city_credit_documents SET status='review',error='Versandstatus unklar; vor erneutem Versand prüfen.' WHERE id=$1 AND status='mailing'",[id]);}
}
