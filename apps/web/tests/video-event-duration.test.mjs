import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('internal event rooms explain and validate their required duration before submitting',()=>{
  const source=readFileSync(new URL('../src/app/components/network-module-workspace.tsx',import.meta.url),'utf8');
  assert.match(source,/Dauer in Minuten \(bei Videoräumen erforderlich\)/);
  assert.match(source,/if\(module==="veranstaltungen"&&videoMeetingsEnabled&&form\.get\("internalMeeting"\)==="on"\)\{/);
  assert.match(source,/!Number\.isFinite\(duration\)\|\|duration<1\|\|duration>1440/);
  assert.match(source,/Ihre Eingaben bleiben erhalten/);
  assert.ok(source.indexOf('const duration=Number(form.get("durationMinutes"))')<source.indexOf('setBusy(true)',source.indexOf('async function submit')));
});
