import {test} from 'node:test';import assert from 'node:assert/strict';import {nextSpeaker} from '../src/app/lib/video-speaker.ts';
test('speaker changes on sustained louder speech, not silence or short interruptions',()=>{
 const a=nextSpeaker({peerId:'',changedAt:0},[{peerId:'a',level:.08}],10000);assert.equal(a.peerId,'a');
 assert.equal(nextSpeaker(a,[{peerId:'b',level:.2}],11000),a);
 assert.equal(nextSpeaker(a,[{peerId:'a',level:.06},{peerId:'b',level:.07}],13000),a);
 assert.equal(nextSpeaker(a,[{peerId:'a',level:.01},{peerId:'b',level:.1}],13000).peerId,'b');
 assert.equal(nextSpeaker(a,[{peerId:'b',level:.01}],13000),a);
});
