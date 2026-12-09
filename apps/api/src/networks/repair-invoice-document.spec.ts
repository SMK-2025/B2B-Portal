import {it,expect,vi} from 'vitest';
import {repairInvoiceDocument} from './repair-invoice-document';
it('preserves original invoice data and changes only the missing PDF plus explicit review status',async()=>{
 const data={number:'OLD-1',issuedOn:'2026-01-01',dueOn:'2026-01-15',order:{id:'o',grossCents:100}};
 const row={id:'i',order_id:'o',number:'OLD-1',status:'ready',payload:JSON.stringify(data),pdf_base64:null};
 const sql={unsafe:vi.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce([{id:'i'}])},render=vi.fn().mockResolvedValue(new Uint8Array([37,80,68,70]));
 expect(await repairInvoiceDocument(sql,'i',render)).toMatchObject({mailSent:false,chargeCreated:false,status:'review'});
 expect(render).toHaveBeenCalledWith(data);expect(sql.unsafe.mock.calls[1][0]).not.toMatch(/INSERT|networkOrders|portal_records|sent_at=/);
 expect(JSON.parse(sql.unsafe.mock.calls[1][1]![2])).toBe(row.payload);
});
it('refuses sent, already-rendered, foreign or concurrently changed documents',async()=>{
 const render=vi.fn();for(const row of [undefined,{status:'sent'},{status:'ready',pdf_base64:'existing'}])await expect(repairInvoiceDocument({unsafe:async()=>row?[row]:[]},'i',render)).rejects.toThrow();
 expect(render).not.toHaveBeenCalled();
});
