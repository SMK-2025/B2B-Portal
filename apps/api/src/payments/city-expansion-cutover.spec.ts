import {afterAll,describe,expect,it} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {CalendarLedger,type CalendarSql} from "./calendar-ledger";
import type {InvoiceData} from "../networks/invoice-document";

// Reuse the isolated database engine, not its contents. Each test starts with
// empty ledgers; this avoids eight concurrent WebAssembly engine startups in CI.
let database:PGlite|undefined;
afterAll(async()=>{await database?.close();});
async function fixture(){
  const db=database??=new PGlite();
  const adapter=(d:any):CalendarSql=>({unsafe:async(q,p=[])=>q.includes("pg_advisory_xact_lock")?[]:q.startsWith("CREATE")?(await d.exec(q),[]):(await d.query(q,p)).rows,begin:work=>d.transaction((tx:any)=>work(adapter(tx)))});
  const ledger=new CalendarLedger();await ledger.initialize(adapter(db));
  await db.exec("TRUNCATE b2b_calendar_invoices,b2b_calendar_collections,b2b_city_order_replacements");
  async function paid(orderId="old",key="2026-12"){
    const c=await ledger.collection(orderId,key,{periodKeys:[key],grossCents:1178,collectOn:key+"-10"});
    const i=await ledger.invoice(orderId,key,number=>({number,issuedOn:key+"-01",dueOn:key+"-10",order:{id:orderId},calendar:{key}} as InvoiceData));
    await ledger.savePdf(i.id,new Uint8Array([1,2,3]));expect(await ledger.claimMail(i.id)).toBe(true);await ledger.mailSent(i.id);
    expect(await ledger.claimIntent(c.id)).toBe(true);await ledger.saveIntent(c.id,"pi_"+orderId+key);await ledger.collectionStatus(c.id,"paid");
    return {invoice:i,collection:c};
  }
  return {db,ledger,paid};
}
describe("durable city-package cutover protection",()=>{
  it("keeps paid invoices and payment references immutable while blocking all future old-order billing",async()=>{
    const f=await fixture();await f.paid();const invoices=JSON.stringify(await f.ledger.invoices("old")),collections=JSON.stringify(await f.ledger.collections("old"));
    const fingerprint=await f.ledger.billingFingerprint("old");await f.ledger.replaceCalendarOrders("new",[{orderId:"old",fingerprint}]);
    expect(await f.ledger.replacementOrder("old")).toBe("new");
    expect(JSON.stringify(await f.ledger.invoices("old"))).toBe(invoices);expect(JSON.stringify(await f.ledger.collections("old"))).toBe(collections);
    await expect(f.ledger.collection("old","2027-01",{periodKeys:["2027-01"],grossCents:1178,collectOn:"2026-12-25"})).rejects.toThrow(/ersetzt/);
    await expect(f.ledger.invoice("old","2027-01",()=>{throw Error("must not create");})).rejects.toThrow(/ersetzt/);
    expect((await f.ledger.document("old",(await f.ledger.invoices("old"))[0].id))?.base64).toBe("AQID");
  });
  it("is idempotent for the same accepted replacement but rejects another one",async()=>{
    const f=await fixture();await f.paid();const sources=[{orderId:"old",fingerprint:await f.ledger.billingFingerprint("old")}];
    await f.ledger.replaceCalendarOrders("new",sources);await f.ledger.replaceCalendarOrders("new",sources);
    await expect(f.ledger.replaceCalendarOrders("other",sources)).rejects.toThrow(/anderweitig/);
    expect((await f.db.query("SELECT * FROM b2b_city_order_replacements")).rows).toHaveLength(1);
  });
  it("rejects a stale quote after the ledger has changed",async()=>{
    const f=await fixture();await f.paid();const fingerprint=await f.ledger.billingFingerprint("old");await f.paid("old","2027-01");
    await expect(f.ledger.replaceCalendarOrders("new",[{orderId:"old",fingerprint}])).rejects.toThrow(/geändert/);expect(await f.ledger.replacementOrder("old")).toBeUndefined();
  });
  it("does not replace a contract when a collection claim has already won",async()=>{
    const f=await fixture();const c=await f.ledger.collection("old","2027-01",{periodKeys:["2027-01"],grossCents:1178,collectOn:"2026-12-25"});
    expect(await f.ledger.claimIntent(c.id)).toBe(true);
    await expect(f.ledger.replaceCalendarOrders("new",[{orderId:"old",fingerprint:await f.ledger.billingFingerprint("old")}])).rejects.toThrow(/nicht abgeschlossen/);
    expect(await f.ledger.replacementOrder("old")).toBeUndefined();expect((await f.ledger.collections("old"))[0].status).toBe("creating");
  });
  it("rolls back the entire cutover if only one of several old orders is unsafe",async()=>{
    const f=await fixture();await f.paid("a");await f.ledger.collection("b","2026-12",{periodKeys:["2026-12"],grossCents:1178,collectOn:"2026-12-10"});
    await expect(f.ledger.replaceCalendarOrders("new",[{orderId:"a",fingerprint:await f.ledger.billingFingerprint("a")},{orderId:"b",fingerprint:await f.ledger.billingFingerprint("b")}])).rejects.toThrow();
    expect(await f.ledger.replacementOrder("a")).toBeUndefined();expect(await f.ledger.replacementOrder("b")).toBeUndefined();
  });
  it("survives a ledger restart without re-enabling the old debit schedule",async()=>{
    const f=await fixture();await f.paid();await f.ledger.replaceCalendarOrders("new",[{orderId:"old",fingerprint:await f.ledger.billingFingerprint("old")}]);
    const restarted=new CalendarLedger(),db=f.db;
    const adapter=(d:any):CalendarSql=>({unsafe:async(q,p=[])=>q.includes("pg_advisory_xact_lock")?[]:q.startsWith("CREATE")?(await d.exec(q),[]):(await d.query(q,p)).rows,begin:work=>d.transaction((tx:any)=>work(adapter(tx)))});
    await restarted.initialize(adapter(db));expect(await restarted.replacementOrder("old")).toBe("new");
    const c=(await restarted.collections("old"))[0];expect(await restarted.claimIntent(c.id)).toBe(false);
  });
  it("continues to record historical reversals after cutover, without a new debit",async()=>{
    const f=await fixture(),p=await f.paid();await f.ledger.replaceCalendarOrders("new",[{orderId:"old",fingerprint:await f.ledger.billingFingerprint("old")}]);
    await f.ledger.collectionStatus(p.collection.id,"review","Rückbuchung prüfen");
    expect((await f.ledger.collections("old"))[0].status).toBe("review");expect(await f.ledger.claimIntent(p.collection.id)).toBe(false);
    expect((await f.ledger.byIntentOrId("pi_old2026-12",""))?.order_id).toBe("old");
  });
  it("rejects invalid source lists and self replacement",async()=>{
    const f=await fixture(),fp=await f.ledger.billingFingerprint("old");
    for(const sources of [[],[{orderId:"new",fingerprint:fp}],[{orderId:"old",fingerprint:"wrong"}],[{orderId:"old",fingerprint:fp},{orderId:"old",fingerprint:fp}]])
      await expect(f.ledger.replaceCalendarOrders("new",sources)).rejects.toThrow(/Ungültige/);
  });
});
