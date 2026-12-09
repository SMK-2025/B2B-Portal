import postgres from 'postgres';
import {repairInvoiceDocument} from '../networks/repair-invoice-document';
async function main(){
 const id=process.argv[2];if(!/^[a-f0-9-]{36}$/.test(id||'')||process.argv[3]!=='--document-only')throw Error('Explizite Belegkennung und Dokumentmodus erforderlich.');
 if(!process.env.DATABASE_URL)throw Error('Datenbank nicht eingerichtet.');
 const sql=postgres(process.env.DATABASE_URL,{max:1,connect_timeout:10});
 try{console.log(JSON.stringify(await repairInvoiceDocument(sql,id)));}finally{await sql.end({timeout:5});}
}
main().catch(()=>{console.error('Rechnungsdokument konnte nicht sicher vervollständigt werden. Kein Versand und kein Einzug ausgelöst.');process.exitCode=1;});
