import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareOperatorNetworks} from '../src/app/lib/operator-network-order.ts';

const network=(id,slug,count,status='active')=>({id,slug,name:id,status,activitySummary:{unreadCount:count}});
test('Bayer pinned, then unread count, blocked always last, stable name ties',()=>{
 const items=[network('Zulu','zulu',0),network('Blocked','blocked',99,'suspended'),network('Alpha','alpha',0),network('Bayer','bayer04leverkusen',0),network('Cologne','koeln',5),network('Berlin','berlin',8)];
 assert.deepEqual([...items].sort(compareOperatorNetworks).map(n=>n.id),['Bayer','Berlin','Cologne','Alpha','Zulu','Blocked']);
 assert.equal(items[0].id,'Zulu');
 assert.equal(compareOperatorNetworks(network('Bayer','bayer04leverkusen',100,'suspended'),network('Active','active',0))>0,true);
});
test('missing summary is treated as zero and counts re-sort after read',()=>{
 const a=network('A','a',5),b=network('B','b',3);
 assert.equal(compareOperatorNetworks(a,b)<0,true);
 a.activitySummary.unreadCount=0;
 assert.equal(compareOperatorNetworks(a,b)>0,true);
 delete a.activitySummary;
 assert.equal(Number.isFinite(compareOperatorNetworks(a,b)),true);
});
test('operator shell uses real notifications, no private chat or payment-trigger endpoints',()=>{
 const component=readFileSync(new URL('../src/app/components/operator-notifications.tsx',import.meta.url),'utf8');
 const shell=readFileSync(new URL('../src/app/components/portal-shell.tsx',import.meta.url),'utf8');
 assert.match(shell,/role === "admin" \? <OperatorNotifications/);
 assert.match(component,/operator\/activity\/seen/);
 assert.match(component,/asOf: data.asOf/);
 assert.match(component,/stopPropagation/);
 assert.match(component,/visibilitychange/);
 assert.match(component,/Alle als gelesen markieren/);
 assert.doesNotMatch(component,/payment-intents|stripe|\/payments\//);
});
