import {Device,type types} from "mediasoup-client";

export type VideoPeer={id:string;userId:string;membershipId:string;role:"host"|"participant"};
type Source="camera"|"microphone"|"screen";
type ProducerInfo={id:string;peerId:string;kind:"audio"|"video";source:Source;paused:boolean};
export type VideoTrack={id:string;peerId:string;source:Source;kind:"audio"|"video";stream:MediaStream;local:boolean};
export type VideoSnapshot={connected:boolean;peerId:string;role:string;peers:VideoPeer[];tracks:VideoTrack[];active:Source[];microphoneBlocked:boolean;error:string};
type Grant={token:string;signalUrl:string;role:"host"|"participant";iceServers?:Array<{urls:string[];username:string;credential:string}>};
type RpcCall={resolve:(value:any)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>};

/** No persistence, token URLs, analytics, recordings or third-party media servers. */
export class NetworkVideoClient {
 private socket:WebSocket|null=null;
 private pending=new Map<number,RpcCall>();private sequence=0;
 private device:Device|null=null;private sendTransport:types.Transport|null=null;private receiveTransport:types.Transport|null=null;
 private producers=new Map<Source,types.Producer>();private consumers=new Map<string,{consumer:types.Consumer;info:ProducerInfo}>();
 private streams=new Map<string,MediaStream>();
 private refreshTimer:ReturnType<typeof setInterval>|null=null;private syncTimer:ReturnType<typeof setTimeout>|null=null;
 private syncing=false;private syncAgain=false;private stopped=false;private connected=false;
 private peerId="";private role="participant";private peers:VideoPeer[]=[];private blocked=false;private error="";
 private preferredPeer="";
 preferSpeaker(peerId:string){if(this.preferredPeer===peerId)return;this.preferredPeer=peerId;this.scheduleSync();}
 constructor(private readonly requestGrant:()=>Promise<Grant>,private readonly changed:(state:VideoSnapshot)=>void,private readonly options:{relayOnly?:boolean}={}){}
 private iceServers(grant:Grant){
  const servers=grant.iceServers||[],hostname=new URL(grant.signalUrl).hostname;
  if(servers.length>1||servers.some(s=>!Array.isArray(s.urls)||s.urls.length!==1||s.urls[0]!==`turns:${hostname}:5349?transport=tcp`||!/^\d{10}:[a-f0-9]{32}$/.test(s.username)||!/^[A-Za-z0-9+/]{27}=$/.test(s.credential)))throw Error("Ungültiger eigener Verbindungs-Fallback.");return servers;
 }
 private emit(){
  if(this.stopped)return;
  const stream=(id:string,track:MediaStreamTrack|null)=>{if(!this.streams.has(id))this.streams.set(id,new MediaStream(track?[track]:[]));return this.streams.get(id)!;};
  const tracks:VideoTrack[]=[...this.producers.entries()].filter(([,p])=>!p.closed).map(([source,p])=>({id:p.id,peerId:this.peerId,source,kind:p.kind,stream:stream(p.id,p.track),local:true}));
  for(const {consumer,info} of this.consumers.values())if(!consumer.closed)tracks.push({id:consumer.id,peerId:info.peerId,source:info.source,kind:consumer.kind,stream:stream(consumer.id,consumer.track),local:false});
  const visible=new Set(tracks.map(track=>track.id));for(const id of this.streams.keys())if(!visible.has(id))this.streams.delete(id);
  this.changed({connected:this.connected,peerId:this.peerId,role:this.role,peers:this.peers,tracks,
   active:[...this.producers.entries()].filter(([,p])=>!p.closed&&!p.paused).map(([source])=>source),microphoneBlocked:this.blocked,error:this.error});
 }
 private async rpc<T=any>(method:string,data:unknown={}):Promise<T>{
  if(this.socket?.readyState!==WebSocket.OPEN)throw Error("Die Videoverbindung ist nicht geöffnet.");
  const id=++this.sequence;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{this.pending.delete(id);reject(Error("Der Videodienst antwortet nicht rechtzeitig."));},10000);
   this.pending.set(id,{resolve,reject,timer});this.socket!.send(JSON.stringify({id,method,data}));
  });
 }
 private fail(message:string){if(this.stopped)return;this.error=message;this.connected=false;this.closeResources();this.emit();}
 private scheduleSync(){if(this.stopped||this.syncTimer)return;this.syncTimer=setTimeout(()=>{this.syncTimer=null;void this.sync().catch(()=>this.fail("Die Medienverbindung wurde unterbrochen. Bitte erneut beitreten."));},150);}
 private onEvent(message:any){
  if(["producerAdded","producerClosed","peersChanged","peerLeft"].includes(message.event))this.scheduleSync();
  if(message.event==="consumerClosed"){
   for(const [id,entry]of this.consumers)if(entry.consumer.id===message.consumerId){entry.consumer.close();this.consumers.delete(id);}this.emit();
  }
  if(message.event==="microphonePermission"){
   this.blocked=message.muted===true;if(this.blocked)void this.stopSource("microphone").catch(()=>{});this.emit();
  }
 }
 async start(networkId:string,eventId:string){
  if(this.stopped||this.socket)throw Error("Bitte den Videoraum schließen und neu öffnen.");
  if(!navigator.mediaDevices||!window.RTCPeerConnection)throw Error("Dieser Browser unterstützt interne Videomeetings nicht.");
  try{
   const grant=await this.requestGrant();if(this.stopped)return;
   const endpoint=new URL(grant.signalUrl);
   if(endpoint.protocol!=="wss:"||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error("Keine sichere Videoverbindung verfügbar.");
   this.socket=new WebSocket(endpoint.href);const socket=this.socket;
   socket.addEventListener("message",event=>{
    let message:any;try{message=JSON.parse(String(event.data));}catch{this.fail("Ungültige Antwort des Videodienstes.");return;}
    if(message.id!==undefined){const call=this.pending.get(message.id);if(call){clearTimeout(call.timer);this.pending.delete(message.id);message.ok?call.resolve(message.data):call.reject(Error("Diese Aktion ist im Videoraum nicht erlaubt."));}}
    else this.onEvent(message);
   });
   socket.addEventListener("close",()=>{if(!this.stopped)this.fail("Die Videoverbindung wurde beendet. Bitte erneut beitreten.");});
   await new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>{socket.close();reject(Error("Der Videodienst ist nicht erreichbar."));},10000);
    socket.addEventListener("open",()=>{clearTimeout(timer);resolve();},{once:true});
    socket.addEventListener("error",()=>{clearTimeout(timer);reject(Error("Die sichere Videoverbindung konnte nicht hergestellt werden."));},{once:true});
    socket.addEventListener("close",()=>{clearTimeout(timer);reject(Error("Die Verbindung wurde vorzeitig geschlossen."));},{once:true});
   });
   const joined=await this.rpc<{peerId:string;peers:VideoPeer[];rtpCapabilities:types.RtpCapabilities}>("join",{token:grant.token,networkId,eventId});
   if(this.stopped)return;this.peerId=joined.peerId;this.peers=joined.peers;this.role=grant.role;
   this.device=new Device();await this.device.load({routerRtpCapabilities:joined.rtpCapabilities});
   const send=await this.rpc("createTransport",{direction:"send"});
   if(this.stopped)return;this.sendTransport=this.device.createSendTransport({...send,iceServers:this.iceServers(grant),iceTransportPolicy:this.options.relayOnly?"relay":"all"});
   const receive=await this.rpc("createTransport",{direction:"receive"});
   if(this.stopped)return;this.receiveTransport=this.device.createRecvTransport({...receive,iceServers:this.iceServers(grant),iceTransportPolicy:this.options.relayOnly?"relay":"all"});
   for(const transport of [this.sendTransport,this.receiveTransport]){
    transport.on("connect",({dtlsParameters},callback,errback)=>{void this.rpc("connectTransport",{transportId:transport.id,dtlsParameters}).then(()=>callback()).catch(errback);});
    transport.on("connectionstatechange",state=>{if(state==="failed")this.fail("Die Medienverbindung ist fehlgeschlagen. Bitte erneut beitreten.");});
   }
   this.sendTransport.on("produce",({kind,rtpParameters,appData},callback,errback)=>{void this.rpc("produce",{transportId:this.sendTransport!.id,kind,rtpParameters,source:appData.source}).then(({id})=>callback({id})).catch(errback);});
   this.connected=true;this.emit();await this.sync();
   if(this.stopped||!this.connected)return;
   this.refreshTimer=setInterval(()=>{void this.renew().catch(()=>this.fail("Die Teilnahmeberechtigung konnte nicht erneuert werden. Die Videoverbindung wurde geschlossen."));},45000);
  }catch(error){this.closeResources();throw error;}
 }
 private async renew(){const grant=await this.requestGrant();if(this.stopped)return;await this.rpc("refresh",{token:grant.token});const iceServers=this.iceServers(grant);await Promise.all([this.sendTransport,this.receiveTransport].filter((t):t is types.Transport=>Boolean(t)).map(t=>t.updateIceServers({iceServers})));this.role=grant.role;this.emit();}
 private async sync(){
  if(this.syncing){this.syncAgain=true;return;}if(!this.connected||!this.device||!this.receiveTransport)return;
  this.syncing=true;
  try{
   do{this.syncAgain=false;
    const view=await this.rpc<{peers:VideoPeer[];producers:ProducerInfo[]}>("peers");if(this.stopped||!this.connected)return;this.peers=view.peers;
    const available=view.producers.filter(p=>p.peerId!==this.peerId);
    // Conservative initial limits; never subscribe every participant to every HD stream.
    const selected=[...available.filter(p=>p.kind==="audio").slice(0,19),
     ...available.filter(p=>p.kind==="video").sort((a,b)=>Number(b.source==="screen")-Number(a.source==="screen")||Number(b.peerId===this.preferredPeer)-Number(a.peerId===this.preferredPeer)).slice(0,5)];
    const ids=new Set(selected.map(p=>p.id));
    for(const [id,{consumer}]of this.consumers)if(!ids.has(id)){consumer.close();this.consumers.delete(id);await this.rpc("closeConsumer",{consumerId:consumer.id}).catch(()=>{});}
    for(const info of selected){if(this.consumers.has(info.id))continue;
     // Another member may switch a camera off between listing and subscribing.
     // A disappearing source must not disconnect the entire meeting.
     try {
      const remote=await this.rpc("consume",{transportId:this.receiveTransport.id,producerId:info.id,rtpCapabilities:this.device.rtpCapabilities});
      if(this.stopped||!this.connected)return;
      const consumer=await this.receiveTransport.consume(remote);
      if(this.stopped||!this.connected){consumer.close();return;}
      this.consumers.set(info.id,{consumer,info});await this.rpc("resumeConsumer",{consumerId:consumer.id});
     } catch {if(this.stopped||!this.connected)return;}
    }
    this.emit();
   }while(this.syncAgain&&!this.stopped);
  }finally{this.syncing=false;}
 }
 async toggle(source:Source){
  if(!this.connected||!this.sendTransport||!this.device)throw Error("Bitte zuerst dem Videoraum beitreten.");
  const existing=this.producers.get(source);
  if(existing){if(existing.paused&&source==="microphone"&&!this.blocked){await this.rpc("resumeProducer",{producerId:existing.id});existing.resume();this.emit();return;}
   await this.stopSource(source);return;}
  if(source==="microphone"&&this.blocked)throw Error("Der Veranstalter hat dein Mikrofon stummgeschaltet.");
  let stream:MediaStream|null=null;
  try{
   if(source==='screen'&&typeof navigator.mediaDevices?.getDisplayMedia!=='function')throw Error('Dieser Browser unterstützt keine Bildschirmfreigabe. Bitte dafür einen aktuellen Desktop-Browser verwenden.');
   if(source!=='screen'&&typeof navigator.mediaDevices?.getUserMedia!=='function')throw Error('Kamera und Mikrofon sind in diesem Browser nicht verfügbar. Bitte einen aktuellen Browser mit sicherer Verbindung verwenden.');
   stream=source==="screen"?await navigator.mediaDevices.getDisplayMedia({video:true,audio:false}):await navigator.mediaDevices.getUserMedia(source==="camera"?{video:{width:{ideal:640},height:{ideal:360},frameRate:{ideal:20,max:30}},audio:false}:{audio:{echoCancellation:true,noiseSuppression:true},video:false});
   if(this.stopped||!this.connected){stream.getTracks().forEach(t=>t.stop());return;}
   const track=stream.getTracks()[0];if(!track)throw Error("Kein Gerät verfügbar.");
   const producer=await this.sendTransport.produce({track,appData:{source},...(source==="microphone"?{codecOptions:{opusDtx:true,opusFec:true}}:{encodings:[{maxBitrate:source==="screen"?1500000:600000}]})});
   if(this.stopped||!this.connected){producer.close();stream.getTracks().forEach(t=>t.stop());return;}
   this.producers.set(source,producer);track.onended=()=>{void this.stopSource(source).catch(()=>{});};this.emit();
  }catch(error){stream?.getTracks().forEach(t=>t.stop());throw error;}
 }
 private async stopSource(source:Source){const producer=this.producers.get(source);if(!producer)return;this.producers.delete(source);if(producer.track)producer.track.onended=null;producer.close();producer.track?.stop();this.emit();await this.rpc("closeProducer",{producerId:producer.id}).catch(()=>{});}
 async mute(peerId:string,muted:boolean){await this.rpc("moderateMicrophone",{peerId,muted});}
 private closeResources(){
  this.connected=false;if(this.refreshTimer)clearInterval(this.refreshTimer);if(this.syncTimer)clearTimeout(this.syncTimer);
  this.refreshTimer=null;this.syncTimer=null;
  for(const producer of this.producers.values()){if(producer.track)producer.track.onended=null;producer.close();producer.track?.stop();}this.producers.clear();
  for(const {consumer}of this.consumers.values())consumer.close();this.consumers.clear();
  this.streams.clear();
  this.sendTransport?.close();this.receiveTransport?.close();this.sendTransport=null;this.receiveTransport=null;
  for(const call of this.pending.values()){clearTimeout(call.timer);call.reject(Error("Videoverbindung geschlossen."));}this.pending.clear();
  const socket=this.socket;this.socket=null;if(socket&&socket.readyState<WebSocket.CLOSING)socket.close();
 }
 close(){this.stopped=true;this.closeResources();}
}
