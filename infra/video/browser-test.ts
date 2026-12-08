import {NetworkVideoClient,type VideoSnapshot} from "../../apps/web/src/app/lib/network-video-client";
const member=new URL(location.href).searchParams.get("member")||"a";
const relayOnly=new URL(location.href).searchParams.get("relay")==="1";
let client:NetworkVideoClient|null=null,view:VideoSnapshot|null=null,audio:AudioContext|null=null,animation=0;
const elements=new Map<string,HTMLElement>();
const status=document.getElementById("status")!,media=document.getElementById("media")!;
function render(next:VideoSnapshot){view=next;status.textContent=JSON.stringify({member,connected:next.connected,peers:next.peers.length,microphoneBlocked:next.microphoneBlocked,localTracks:next.tracks.filter(t=>t.local).map(t=>t.source),remoteTracks:next.tracks.filter(t=>!t.local).map(t=>t.source),error:next.error},null,2);
 const visible=new Set(next.tracks.map(t=>t.id));for(const [id,el]of elements)if(!visible.has(id)){el.remove();elements.delete(id);}
 for(const track of next.tracks){if(elements.has(track.id))continue;const card=document.createElement("article"),label=document.createElement("p");label.textContent=`${track.local?"Eigenes Signal":"Empfangen"}: ${track.source}`;card.append(label);const el=document.createElement(track.kind==="video"?"video":"audio");el.autoplay=true;if(el instanceof HTMLVideoElement)el.playsInline=true;el.muted=true;el.srcObject=track.stream;card.append(el);media.append(card);elements.set(track.id,card);void el.play().catch(()=>{});}
}
async function action(run:()=>Promise<unknown>){try{await run();}catch(e){status.textContent+=`\nFEHLER: ${e instanceof Error?e.message:String(e)}`;}}
document.getElementById("join")!.onclick=()=>void action(async()=>{client?.close();client=new NetworkVideoClient(async()=>{const r=await fetch(`/grant?member=${member}`,{method:"POST"});if(!r.ok)throw Error("Testzugang nicht verfügbar");return r.json();},render,{relayOnly});await client.start(member==="foreign"?"browser-foreign":"browser-test","test-only");});
for(const source of ["camera","microphone","screen"] as const)document.getElementById(source)!.onclick=()=>void action(()=>client!.toggle(source));
// Test-only adapter publishes browser-generated tracks through the real client transport.
// No camera/microphone permission or device capture is used for these signals.
document.getElementById("synthetic")!.onclick=()=>void action(async()=>{
 if(!client||!view?.connected)throw Error("Zuerst beitreten");const c=client as any;
 const canvas=document.getElementById("test-canvas") as HTMLCanvasElement,ctx=canvas.getContext("2d")!;
 function draw(){ctx.fillStyle=member==="a"?"#5666df":"#087f83";ctx.fillRect(0,0,640,360);ctx.fillStyle="white";ctx.font="30px system-ui";ctx.fillText(`Teilnehmer ${member} · ${Date.now()}`,20,120);ctx.fillRect((Date.now()/8)%600,220,35,50);animation=requestAnimationFrame(draw);}draw();
 const video=canvas.captureStream(15).getVideoTracks()[0];const vp=await c.sendTransport.produce({track:video,appData:{source:"camera"},encodings:[{maxBitrate:400000}]});c.producers.set("camera",vp);
 audio=new AudioContext();const oscillator=audio.createOscillator(),gain=audio.createGain(),out=audio.createMediaStreamDestination();gain.gain.value=0.01;oscillator.connect(gain);gain.connect(out);oscillator.start();
 const ap=await c.sendTransport.produce({track:out.stream.getAudioTracks()[0],appData:{source:"microphone"}});c.producers.set("microphone",ap);c.emit();
});
document.getElementById("presentation")!.onclick=()=>void action(async()=>{
 if(!client||!view?.connected)throw Error("Zuerst beitreten");const c=client as any;if(c.producers.has("screen"))throw Error("Testpräsentation läuft bereits");
 const canvas=document.getElementById("test-canvas") as HTMLCanvasElement;
 const producer=await c.sendTransport.produce({track:canvas.captureStream(10).getVideoTracks()[0],appData:{source:"screen"},encodings:[{maxBitrate:500000}]});c.producers.set("screen",producer);c.emit();
});
for(const [id,muted]of [["mute",true],["unmute",false]] as const)document.getElementById(id)!.onclick=()=>void action(async()=>{
 const other=view?.peers.find(p=>p.id!==view?.peerId);if(!other||!client)throw Error("Kein anderer Teilnehmer");await client.mute(other.id,muted);status.textContent+=muted?"\nStummschaltung bestätigt":"\nMikrofonfreigabe bestätigt";
});
document.getElementById("test-mic")!.onclick=()=>void action(async()=>{
 if(!client||!view?.connected)throw Error("Zuerst beitreten");if(view.microphoneBlocked)throw Error("Vom Veranstalter gesperrt — keine Aufnahme gestartet");
 const c=client as any;if(c.producers.has("microphone"))throw Error("Mikrofon läuft bereits");
 if(!audio||audio.state==="closed")audio=new AudioContext();const oscillator=audio.createOscillator(),gain=audio.createGain(),out=audio.createMediaStreamDestination();gain.gain.value=0.01;oscillator.connect(gain);gain.connect(out);oscillator.start();
 const track=out.stream.getAudioTracks()[0];try{const producer=await c.sendTransport.produce({track,appData:{source:"microphone"}});c.producers.set("microphone",producer);c.emit();}catch(e){track.stop();oscillator.stop();throw e;}
});
document.getElementById("measure")!.onclick=()=>void action(async()=>{if(!client)throw Error("Zuerst beitreten");const c=client as any,results=[],connections=[];for(const {consumer,info}of c.consumers.values()){const stats=await consumer.getStats();stats.forEach((s:any)=>{if(s.type==="inbound-rtp")results.push({source:info.source,bytesReceived:s.bytesReceived,packetsReceived:s.packetsReceived,framesDecoded:s.framesDecoded,packetsLost:s.packetsLost});});}for(const [direction,t]of [["send",c.sendTransport],["receive",c.receiveTransport]])if(t){const stats=await t.getStats();stats.forEach((s:any)=>{if(s.type==="transport"&&s.selectedCandidatePairId){const pair=stats.get(s.selectedCandidatePairId),candidate=pair&&stats.get(pair.localCandidateId);connections.push({direction,state:pair?.state,candidateType:candidate?.candidateType,protocol:candidate?.protocol,relayProtocol:candidate?.relayProtocol});}});}status.textContent+="\nEMPFANG: "+JSON.stringify(results)+"\nVERBINDUNG: "+JSON.stringify(connections);});
function stop(){const tracks=view?.tracks.filter(t=>t.local).flatMap(t=>t.stream.getTracks())||[];client?.close();cancelAnimationFrame(animation);void audio?.close();status.textContent="Test verlassen — Medien beendet\nAlle lokalen Tracks beendet: "+tracks.every(t=>t.readyState==="ended");media.replaceChildren();elements.clear();}
document.getElementById("stop")!.onclick=stop;window.addEventListener("pagehide",stop);
