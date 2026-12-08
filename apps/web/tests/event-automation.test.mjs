import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/app/components/network-module-workspace.tsx",import.meta.url),"utf8");
test("event automation remains opt-in and legacy recurrence hints are never silently converted",()=>{
 assert.match(source,/NEXT_PUBLIC_EVENT_AUTOMATION_ENABLED===\"true\"/);
 assert.match(source,/!editing&&module===\"veranstaltungen\"&&eventAutomationEnabled&&form.get\(\"createSeries\"\)===\"on\"/);
 assert.match(source,/recurrence: form.get\(\"recurrence\"\)\?\?editing\?\.data.recurrence/);
 assert.match(source,/timezone:\"Europe\/Berlin\"/);
});

test("legacy event create and edit permissions remain initiator-only before explicit activation",()=>{
 assert.match(source,/item.type===\"event\"&&!videoMeetingsEnabled&&!eventAutomationEnabled/);
 assert.match(source,/module===\"veranstaltungen\"&&!videoMeetingsEnabled&&!eventAutomationEnabled/);
 assert.match(source,/\? access\?\.isInitiator/);
});
test("reminders, series stop and actual online attendance are exposed without spreadsheet exports",()=>{
 assert.match(source,/data.reminderMinutes=/);assert.match(source,/events\/\$\{item.id\}\/series\/stop/);
 const attendance=readFileSync(new URL("../src/app/components/event-attendance-management.tsx",import.meta.url),"utf8");
 assert.match(attendance,/onlineMinutes/);assert.match(attendance,/zuletzt bestätigt/);assert.doesNotMatch(attendance,/als Excel|\.xlsx|\.csv/);
});
