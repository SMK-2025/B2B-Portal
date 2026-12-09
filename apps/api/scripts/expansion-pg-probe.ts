import postgres from "postgres";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import {CalendarLedger,type CalendarSql} from "../src/payments/calendar-ledger";
async function main(){
 const url=process.env.EXPANSION_TEST_DATABASE_URL;if(!url)throw Error("Isolated database connection missing");
 const schema="un_city_test_"+randomUUID().replaceAll("-","");if(!/^un_city_test_[a-f0-9]{32}$/.test(schema))throw Error("Invalid test schema");
 const admin=postgres(url,{max:1,connect_timeout:15,onnotice:()=>{}});let a:ReturnType<typeof postgres>|undefined,b:ReturnType<typeof postgres>|undefined;
 try{
  await admin.unsafe(`CREATE SCHEMA "${schema}"`);
  const options={max:1,connect_timeout:15,onnotice:()=>{},connection:{search_path:schema,application_name:"un-city-expansion-isolated-test"}};
  a=postgres(url,options);b=postgres(url,options);
  for(const sql of [a,b])assert.equal((await sql.unsafe("SELECT current_schema() AS name"))[0].name,schema,"Never run the probe against public tables");
  const first=new CalendarLedger(),second=new CalendarLedger();await first.initialize(a as unknown as CalendarSql);await second.initialize(b as unknown as CalendarSql);
  let replacementWins=0,collectionWins=0;
  for(let i=0;i<12;i++){
   const old="isolated-old-"+i,fp=await first.billingFingerprint(old);
   const work=[()=>first.replaceCalendarOrders("isolated-new-"+i,[{orderId:old,fingerprint:fp}]),()=>second.collection(old,"2027-01",{periodKeys:["2027-01"],grossCents:1178,collectOn:"2026-12-25"})];
   const results=await Promise.allSettled((i%2?work.reverse():work).map(f=>f()));
   const replacement=await first.replacementOrder(old),collections=await second.collections(old);
   if(replacement){replacementWins++;assert.equal(collections.length,0);}else{collectionWins++;assert.equal(collections.length,1);}
   assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  }
  const pending=await first.collection("claim-old","2027-02",{periodKeys:["2027-02"],grossCents:1178,collectOn:"2027-01-29"}),fp=await first.billingFingerprint("claim-old");
  const pair=await Promise.allSettled([first.claimIntent(pending.id),second.replaceCalendarOrders("claim-new",[{orderId:"claim-old",fingerprint:fp}])]);
  assert.equal(pair[0].status,"fulfilled");assert.equal(pair[1].status,"rejected");assert.equal(await first.replacementOrder("claim-old"),undefined);
  const completedFp=await first.billingFingerprint("replacement-first");await first.replaceCalendarOrders("replacement-first-new",[{orderId:"replacement-first",fingerprint:completedFp}]);
  await assert.rejects(second.collection("replacement-first","2027-03",{periodKeys:["2027-03"],grossCents:1178,collectOn:"2027-02-26"}));
  assert.equal(await second.replacementOrder("replacement-first"),"replacement-first-new");
  process.stdout.write(JSON.stringify({postgresTwoConnectionTest:true,rounds:12,replacementWins,collectionWins,startedDebitBlocksCutover:true,replacementPersistsAcrossConnections:true,productionRowsChanged:0})+"\n");
 }finally{await a?.end({timeout:5});await b?.end({timeout:5});await admin.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);await admin.end({timeout:5});}
}
main().catch(e=>{process.stderr.write("Isolated PostgreSQL cutover test failed: "+String(e.message).replace(/postgres(?:ql)?:\/\/[^\s]+/g,"[connection]")+"\n");process.exitCode=1;});
