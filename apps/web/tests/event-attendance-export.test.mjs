import {test} from 'node:test';
import assert from 'node:assert/strict';
import {filterAttendance,attendanceTotals,attendanceFilterLabel,attendanceExportHtml} from '../src/app/lib/event-attendance-export.ts';
const rows=[{memberName:'Mara',organizationName:'Hotelbedarf',response:'registered',attendance:'pending',companionCount:1,guestNames:['Alex']},{memberName:'Ben',organizationName:'Beratung',response:'registered',attendance:'present',companionCount:0,guestNames:[]},{memberName:'Cora',organizationName:'Handel',response:'declined',attendance:'absent',companionCount:0,guestNames:[]},{memberName:'Dirk',organizationName:'Digital',response:'pending',attendance:'pending',companionCount:0,guestNames:[]}];
const all={search:'',response:'all',attendance:'all'};
test('response and presence filters are independent and combine with search',()=>{
 assert.deepEqual(filterAttendance(rows,{...all,response:'registered'}).map(r=>r.memberName),['Mara','Ben']);
 assert.deepEqual(filterAttendance(rows,{...all,response:'registered',attendance:'pending'}).map(r=>r.memberName),['Mara']);
 assert.deepEqual(filterAttendance(rows,{...all,response:'pending'}).map(r=>r.memberName),['Dirk']);
 assert.deepEqual(filterAttendance(rows,{...all,attendance:'pending'}).map(r=>r.memberName),['Mara','Dirk']);
 assert.deepEqual(filterAttendance(rows,{...all,response:'registered',search:'  HOTEL  '}).map(r=>r.memberName),['Mara']);
 assert.equal(filterAttendance(rows,{...all,response:'declined',attendance:'present'}).length,0);
});
test('filtered exports contain only selected people, correct status and person totals',()=>{
 const f={...all,response:'registered',attendance:'pending'},selected=filterAttendance(rows,f);
 assert.deepEqual(attendanceTotals(selected),{members:1,companions:1,guests:1,persons:3});
 for(const kind of ['pdf','excel']){
  const html=attendanceExportHtml({title:'Netzwerktreffen',rows:selected,filterLabel:attendanceFilterLabel(f),kind});
  assert.match(html,/Mara/);assert.match(html,/Alex/);assert.match(html,/3 Personen in dieser Auswahl/);
  assert.doesNotMatch(html,/>Ben<|>Cora<|>Dirk</);assert.match(html,/Noch nicht geprüft/);
 }
 assert.deepEqual(attendanceTotals([]),{members:0,companions:0,guests:0,persons:0});
});
test('export escapes HTML and neutralizes spreadsheet formulas without exposing notes or history',()=>{
 const malicious={...rows[0],memberName:'=HYPERLINK("bad")',organizationName:'<script>bad</script>',note:'PRIVATE_NOTE',history:['PRIVATE_HISTORY']};
 const html=attendanceExportHtml({title:'<img src=x>',rows:[malicious],filterLabel:'<b>filter</b>',kind:'excel'});
 assert.match(html,/&#39;=HYPERLINK/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>|<img|PRIVATE_NOTE|PRIVATE_HISTORY/);
});
