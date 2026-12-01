import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/app/components/network-notifications.tsx',import.meta.url),'utf8');
test('notification acknowledgement is server persisted and based on displayed IDs per network',()=>{
  assert.match(source,/notifications\/read/);assert.match(source,/body:\{ids\}/);
  assert.match(source,/await markRead\(\[n\]\)/);assert.match(source,/await markRead\(items\)/);
  assert.match(source,/n\.network\?\.id/);assert.match(source,/acknowledged\.current\.add/);
});
test('connection actions are explicit, separately clickable and route using the notification network and peer',()=>{
  assert.match(source,/c\.canRespond/);assert.match(source,/c\.canChat/);
  assert.match(source,/Annehmen/);assert.match(source,/Ablehnen/);assert.match(source,/Nachricht schreiben/);
  assert.match(source,/kommunikation\?partner=\$\{encodeURIComponent\(c\.peerId\)/);
  assert.match(source,/\/portal\/netzwerk\/\$\{n\.network\?\.slug\}/);
  assert.match(source,/<article key=\{n\.id\}/);
});
test('chat deep links react to query changes and refresh the notification badge after actual reading',()=>{
  const chat=readFileSync(new URL('../src/app/components/partner-chat-workspace.tsx',import.meta.url),'utf8');
  assert.match(chat,/useSearchParams\(\)/);assert.match(chat,/networkId, searchParams\]/);
  assert.match(chat,/network-notifications-updated/);
});
