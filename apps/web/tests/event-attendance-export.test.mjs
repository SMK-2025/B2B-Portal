import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {filterAttendance,attendanceTotals} from '../src/app/lib/event-attendance-export.ts';
const rows=[{memberName:'Mara',organizationName:'Hotelbedarf',response:'registered',attendance:'pending',companionCount:1,guestNames:['Alex']},{memberName:'Ben',organizationName:'Beratung',response:'registered',attendance:'present',companionCount:0,guestNames:[]},{memberName:'Cora',organizationName:'Handel',response:'declined',attendance:'absent',companionCount:0,guestNames:[]},{memberName:'Dirk',organizationName:'Digital',response:'pending',attendance:'pending',companionCount:0,guestNames:[]}];
const all={search:'',response:'all',attendance:'all'};
test('response, presence and search filters remain independent',()=>{
 assert.deepEqual(filterAttendance(rows,{...all,response:'registered'}).map(r=>r.memberName),['Mara','Ben']);
 assert.deepEqual(filterAttendance(rows,{...all,response:'registered',attendance:'pending'}).map(r=>r.memberName),['Mara']);
 assert.deepEqual(filterAttendance(rows,{...all,response:'pending'}).map(r=>r.memberName),['Dirk']);
 assert.deepEqual(filterAttendance(rows,{...all,attendance:'pending'}).map(r=>r.memberName),['Mara','Dirk']);
 assert.deepEqual(filterAttendance(rows,{...all,response:'registered',search:' HOTEL '}).map(r=>r.memberName),['Mara']);
});
test('selection totals include exactly the filtered members, companions and guests',()=>{
 assert.deepEqual(attendanceTotals(filterAttendance(rows,{...all,response:'registered',attendance:'pending'})),{members:1,companions:1,guests:1,persons:3});
 assert.deepEqual(attendanceTotals([]),{members:0,companions:0,guests:0,persons:0});
});
test('attendance UI is compact and offers real PDF downloads only',()=>{
 const ui=readFileSync(new URL('../src/app/components/event-attendance-management.tsx',import.meta.url),'utf8');
 const workspace=readFileSync(new URL('../src/app/components/network-module-workspace.tsx',import.meta.url),'utf8');
 assert.match(ui,/PDF herunterladen/);assert.match(ui,/details className="eventAttendanceEntry"/);assert.doesNotMatch(ui,/Excel/);
 assert.match(workspace,/attendance\/pdf/);assert.match(workspace,/application\/pdf/);assert.doesNotMatch(workspace,/vnd\.ms-excel|window\.print|attendanceExportHtml/);
});
