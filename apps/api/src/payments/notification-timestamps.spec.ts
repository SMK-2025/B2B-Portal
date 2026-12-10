import {describe,it,expect} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {CalendarLedger,type CalendarSql} from "./calendar-ledger";

describe("stable payment notification timestamps",()=>{
  it("keeps repeated reconciliation read and preserves review protection",async()=>{
    const db=new PGlite();
    const adapter=(d:any):CalendarSql=>({unsafe:async(q,p=[])=>q.includes("pg_advisory_xact_lock")?[]:q.startsWith("CREATE")?(await d.exec(q),[]):(await d.query(q,p)).rows,begin:work=>d.transaction((tx:any)=>work(adapter(tx)))});
    const ledger=new CalendarLedger();
    try {
      await ledger.initialize(adapter(db));
      await ledger.collection("order","month",{periodKeys:["month"],grossCents:1178,collectOn:"2026-12-10"});
      const row=(await ledger.collections("order"))[0];
      await ledger.saveIntent(row.id,"pi_test");
      await ledger.collectionStatus(row.id,"paid");
      await db.query("UPDATE b2b_calendar_collections SET updated_at='2026-12-01T10:00:00Z' WHERE id=$1",[row.id]);
      await ledger.saveIntent(row.id,"pi_test");
      await ledger.collectionStatus(row.id,"paid");
      const [unchanged]=await ledger.internalQuery("SELECT * FROM b2b_calendar_collections WHERE id=$1",[row.id]);
      expect(new Date(unchanged.updated_at).toISOString()).toBe("2026-12-01T10:00:00.000Z");
      expect(unchanged.status).toBe("paid");
      expect(unchanged.payload.grossCents).toBe(1178);
      await expect(ledger.saveIntent(row.id,"pi_foreign")).rejects.toThrow();
      await ledger.collectionStatus(row.id,"review","Check required");
      await ledger.collectionStatus(row.id,"paid");
      expect((await ledger.collections("order"))[0].status).toBe("review");
    } finally {await db.close();}
  });
});
