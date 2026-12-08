import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("video stays opt-in, leaves existing online events alone and loads the client lazily",()=>{
 const workspace=source("../src/app/components/network-module-workspace.tsx");
 assert.match(workspace,/NEXT_PUBLIC_VIDEO_MEETINGS_ENABLED===\"true\"/);
 assert.match(workspace,/dynamic\(\(\)=>import\(\"\.\/network-video-meeting\"\)/);
 assert.match(workspace,/item\.data\.meetingProvider===\"internal\"/);
 assert.match(workspace,/if\(videoMeetingsEnabled\)data\.meetingProvider/);
});
test("media permissions only expand on network routes when explicitly enabled",()=>{
 const config=source("../next.config.ts");
 assert.match(config,/camera=\(\), microphone=\(\), geolocation=\(\)/);
 assert.match(config,/NEXT_PUBLIC_VIDEO_MEETINGS_ENABLED===\"true\"/);
 assert.match(config,/source:\"\/portal\/netzwerk\/:path\*\"/);
 assert.match(config,/camera=\(self\), microphone=\(self\), display-capture=\(self\), geolocation=\(\)/);
});
test("video credentials are sent in RPC messages, renewed and never stored in URLs or browser storage",()=>{
 const client=source("../src/app/lib/network-video-client.ts");
 assert.match(client,/new WebSocket\(endpoint\.href\)/);
 assert.match(client,/endpoint\.search\|\|endpoint\.hash/);
 assert.match(client,/\"join\",\{token:grant\.token,networkId,eventId\}/);
 assert.match(client,/\"refresh\",\{token:grant\.token\}/);
 assert.doesNotMatch(client,/localStorage|sessionStorage|console\.(log|debug)|MediaRecorder|RTCIceServer/);
});
test("camera, microphone and screen capture require an explicit action and all tracks close on exit",()=>{
 const client=source("../src/app/lib/network-video-client.ts");
 const capture=client.slice(client.indexOf("async toggle("));
 assert.doesNotMatch(client.slice(0,client.indexOf("async toggle(")),/getUserMedia|getDisplayMedia/);
 assert.match(capture,/getDisplayMedia/);assert.match(capture,/getUserMedia/);
 assert.match(client,/producer\.track\?\.stop\(\)/);
 assert.match(client,/close\(\)\{this\.stopped=true;this\.closeResources\(\)/);
 const view=source("../src/app/components/network-video-meeting.tsx");
 assert.match(view,/client\.current\?\.close\(\)/);assert.match(view,/\.showModal\(\)/);
 assert.match(view,/Mikrofon ein/);assert.match(view,/Bildschirm teilen/);
});
test("video layout has bounded scrollable dialogs and equal responsive control columns",()=>{
 const css=source("../src/app/components/network-video-meeting.css");
 assert.match(css,/max-height:calc\(100dvh - 32px\)/);
 assert.match(css,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
 assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/min-height:46px/);assert.match(css,/overflow-wrap:anywhere/);
 assert.match(css,/\.networkVideoWelcome>button\{min-height:46px/);
});
test("fallback uses only the authenticated API's own TLS relay and never a public third-party relay",()=>{
 const client=source("../src/app/lib/network-video-client.ts");
 assert.match(client,/turns:\$\{hostname\}:5349\?transport=tcp/);assert.match(client,/iceServers:this.iceServers\(grant\)/);assert.match(client,/updateIceServers/);
 assert.doesNotMatch(client,/stun:stun\.l\.google|global\.stun|turn\.twilio/);
});
