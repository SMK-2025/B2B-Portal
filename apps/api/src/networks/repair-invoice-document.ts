import type {InvoiceData} from './invoice-document';
import {zugferdInvoice} from './zugferd-invoice';
type Sql={unsafe(q:string,args?:any[]):Promise<any[]>};
/** Restore the missing document only. Never creates a number, changes a contract, sends mail or calls Stripe. */
export async function repairInvoiceDocument(sql:Sql,id:string,render=(data:InvoiceData)=>zugferdInvoice(data)){
 const row=(await sql.unsafe('SELECT id,order_id,number,payload,status,pdf_base64 FROM b2b_invoices WHERE id=$1',[id]))[0];
 if(!row||row.status!=='ready'||row.pdf_base64)throw Error('Kein eindeutig fehlendes, unversendetes Rechnungsdokument.');
 const data:InvoiceData=typeof row.payload==='string'?JSON.parse(row.payload):row.payload;
 if(!data||data.number!==row.number||data.order?.id!==row.order_id||!data.issuedOn||!data.dueOn)throw Error('Rechnungszuordnung stimmt nicht überein.');
 const bytes=await render(data);
 const saved=await sql.unsafe("UPDATE b2b_invoices SET pdf_base64=$2,status='review',error='Rechnungsdokument wiederhergestellt. Bisherigen Versand vor einer Freigabe prüfen; kein automatischer Neuversand.' WHERE id=$1 AND status='ready' AND pdf_base64 IS NULL AND payload=$3::text::jsonb RETURNING id",[id,Buffer.from(bytes).toString('base64'),JSON.stringify(row.payload)]);
 if(saved.length!==1)throw Error('Rechnungsstand wurde während der Prüfung geändert. Keine Wiederholung auslösen.');
 return {id,number:row.number,documentRestored:true,mailSent:false,chargeCreated:false,status:'review'};
}
