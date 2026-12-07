import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/app/'+p,import.meta.url),'utf8');
test('rebrand notice is limited to the public homepage and preserves access messaging',()=>{
 const code=read('components/rebrand-announcement.tsx');
 assert.match(read('page.tsx'),/<RebrandAnnouncement/);
 assert.doesNotMatch(read('layout.tsx'),/RebrandAnnouncement/);
 assert.match(code,/Aus B2B-Matching\.de wird/);
 assert.match(code,/Ihr Konto, Ihr Passwort und Ihre Unternehmensseite ziehen mit/);
 assert.match(code,/unternehmer-netzwerke-symbol\.svg/);
});
test('notice waits for privacy choice, remembers dismissal and supports native keyboard closing',()=>{
 const code=read('components/rebrand-announcement.tsx');
 assert.match(code,/parseConsent\(localStorage.getItem\(CONSENT_KEY\)\)/);
 assert.match(code,/consent-updated/);
 assert.ok(code.includes('[aria-modal="true"]:not(dialog),dialog[open]'));
 assert.match(code,/localStorage.setItem\(NOTICE_KEY,"dismissed"\)/);
 assert.match(code,/showModal\(\)/);
 assert.match(code,/onCancel=/);
 assert.match(code,/aria-labelledby="rebrand-title"/);
 assert.match(read('components/rebrand-announcement.module.css'),/prefers-reduced-motion:reduce/);
});
