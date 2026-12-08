import {createServer} from "node:http";
import {randomUUID,createPublicKey} from "node:crypto";
import {WebSocketServer,WebSocket} from "ws";
import {createWorker} from "mediasoup";
import sessionAuth from "./auth/meeting-session.js";
import ticketAuth from "./auth/meeting-ticket.js";
const {MeetingSessions}=sessionAuth;
const {meetingRoomKey}=ticketAuth;
const codecs=[{kind:"audio",mimeType:"audio/opus",clockRate:48000,channels:2},
  {kind:"video",mimeType:"video/VP8",clockRate:90000}];

/** Local-only signaling listener. Production TLS must terminate at the same host.
 * No recordings, raw media files, attendee emails, passwords or token logs.
 */
export async function createVideoService(config) {
  const {publicKey,allowedOrigins,port=0,workerCount=1,mediaIp="127.0.0.1",announcedAddress,
    maxPerRoom=20,maxTotal=40,maxRooms=3}=config;
  if(createPublicKey(publicKey).asymmetricKeyType!=="ed25519")throw Error("Ed25519 public key required");
  if(!Array.isArray(allowedOrigins)||!allowedOrigins.length||allowedOrigins.some(o=>new URL(o).origin!==o))throw Error("Exact allowed origins required");
  if(!Number.isInteger(workerCount)||workerCount<1||workerCount>5||!Number.isInteger(maxRooms)||maxRooms<1)throw Error("Invalid worker configuration");
  const gate=new MeetingSessions(publicKey,maxPerRoom,maxTotal),peers=new Map(),rooms=new Map(),workers=[];
  let stopping=false,healthy=true;
  const presenceWrites=new Set();
  function presence(peer,kind){
    if(!config.presence||!peer.claims)return Promise.resolve();
    const task=Promise.resolve().then(()=>config.presence({version:1,sessionId:peer.id,networkId:peer.claims.networkId,eventId:peer.claims.eventId,userId:peer.claims.userId,membershipId:peer.claims.membershipId,kind,at:new Date().toISOString()}));
    presenceWrites.add(task);task.finally(()=>presenceWrites.delete(task)).catch(()=>{healthy=false;});return task;
  }
  function send(peer,message) {
    if(peer.socket.readyState!==WebSocket.OPEN)return;
    if(peer.socket.bufferedAmount>1024*1024){disconnect(peer,1013,"Connection overloaded");return;}
    peer.socket.send(JSON.stringify(message));
  }
  function active(peer) {
    if(peers.get(peer.id)!==peer||peer.socket.readyState!==WebSocket.OPEN)throw Error("Closed session");
    return gate.get(peer.id);
  }
  function broadcast(room,message,except) {
    for(const id of room.peers){const peer=peers.get(id);if(peer&&id!==except){
      try {active(peer);send(peer,message);}catch {disconnect(peer,4401,"Authorization expired");}
    }}
  }
  function disconnect(peer,code=1000,reason="Disconnected") {
    if(!peers.delete(peer.id))return;
    if(peer.entered)void presence(peer,"left").catch(()=>{});
    clearTimeout(peer.authorizationTimer);gate.leave(peer.id);
    for(const transport of peer.transports.values())transport.close();
    peer.transports.clear();peer.producers.clear();peer.consumers.clear();
    const room=peer.room;
    if(room){room.peers.delete(peer.id);broadcast(room,{event:"peerLeft",peerId:peer.id});
      if(!room.peers.size){if(rooms.get(room.key)===room)rooms.delete(room.key);room.ready.then(router=>router.close()).catch(()=>{});}
    }
    if(peer.socket.readyState===WebSocket.OPEN)peer.socket.close(code,reason);
  }
  function armExpiry(peer,claims) {
    clearTimeout(peer.authorizationTimer);
    peer.authorizationTimer=setTimeout(()=>disconnect(peer,4401,"Authorization expired"),Math.max(1,claims.expiresAt*1000-Date.now()));
    peer.authorizationTimer.unref();
  }
  function roomFor(claims) {
    const key=meetingRoomKey(claims);if(rooms.has(key))return rooms.get(key);
    if(rooms.size>=maxRooms)throw Error("Room capacity reached");
    const worker=[...workers].sort((a,b)=>a.rooms-b.rooms)[0];worker.rooms++;
    const room={key,worker,peers:new Set(),producers:new Map(),router:null,ready:null};
    room.ready=worker.instance.createRouter({mediaCodecs:codecs}).then(router=>{room.router=router;return router;}).catch(error=>{
      if(rooms.get(key)===room)rooms.delete(key);throw error;
    });
    room.ready.finally(()=>{}).catch(()=>{});
    rooms.set(key,room);
    room.ready.then(router=>router.observer.once("close",()=>{worker.rooms--;})).catch(()=>{worker.rooms--;});
    return room;
  }
  function ownedTransport(peer,id,direction) {
    const transport=peer.transports.get(id);
    if(!transport||transport.closed||(direction&&transport.appData.direction!==direction))throw Error("Unknown transport");return transport;
  }
  function producerInfo(entry) {return {id:entry.producer.id,peerId:entry.peerId,kind:entry.producer.kind,source:entry.source,paused:entry.producer.paused};}
  function peerList(peer) {return gate.peers(peer.id);}
  async function handle(peer,message) {
    const {method,data={}}=message;
    if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid request");
    if(method==="join"){
      if(peer.room)throw Error("Already joined");
      const claims=gate.join(peer.id,data.token,{networkId:data.networkId,eventId:data.eventId});armExpiry(peer,claims);
      try {
        const room=roomFor(claims);peer.room=room;room.peers.add(peer.id);
        const router=await room.ready;active(peer);
        peer.claims=claims;await presence(peer,"joined");peer.entered=true;
        if(!peers.has(peer.id)){await presence(peer,"left");throw Error("Connection closed during join");}active(peer);
        broadcast(room,{event:"peersChanged"},peer.id);
        return {peerId:peer.id,peers:peerList(peer),rtpCapabilities:router.rtpCapabilities,
          producers:[...room.producers.values()].filter(p=>{try {gate.get(p.peerId);return true;}catch{return false;}}).map(producerInfo),expiresAt:claims.expiresAt};
      }catch(error){disconnect(peer,4403,"Meeting unavailable");throw error;}
    }
    const claims=active(peer);if(!peer.room?.router)throw Error("Join required");
    if(method==="refresh"){
      const next=gate.refresh(peer.id,data.token);armExpiry(peer,next);broadcast(peer.room,{event:"peersChanged"});return {expiresAt:next.expiresAt};
    }
    if(method==="peers")return {peers:peerList(peer),producers:[...peer.room.producers.values()].filter(p=>{
      try {gate.requireSameRoom(peer.id,p.peerId);return true;}catch{return false;}
    }).map(producerInfo)};
    if(method==="createTransport"){
      if(!["send","receive"].includes(data.direction)||peer.transports.size>=2||[...peer.transports.values()].some(t=>t.appData.direction===data.direction))throw Error("Transport limit");
      const transport=await peer.room.router.createWebRtcTransport({listenInfos:[{protocol:"udp",ip:mediaIp,
        ...(announcedAddress?{announcedAddress}:{}),portRange:{min:40000,max:40199}}],
        initialAvailableOutgoingBitrate:600000,maxIncomingBitrate:3500000,maxOutgoingBitrate:6000000,
        appData:{direction:data.direction},enableSctp:false});
      try {active(peer);}catch(error){transport.close();throw error;}
      peer.transports.set(transport.id,transport);
      transport.on("dtlsstatechange",state=>{if(state==="closed"||state==="failed")disconnect(peer,4410,"Media connection ended");});
      return {id:transport.id,iceParameters:transport.iceParameters,iceCandidates:transport.iceCandidates,dtlsParameters:transport.dtlsParameters};
    }
    if(method==="connectTransport"){
      const transport=ownedTransport(peer,data.transportId);await transport.connect({dtlsParameters:data.dtlsParameters});active(peer);return {};
    }
    if(method==="produce"){
      const sourceKind={microphone:"audio",screenAudio:"audio",camera:"video",screen:"video"};
      if(!Object.hasOwn(sourceKind,data.source)||sourceKind[data.source]!==data.kind||peer.producers.size>=4||[...peer.producers.values()].some(p=>p.appData.source===data.source))throw Error("Producer limit or invalid source");
      if(data.source==="microphone"&&peer.microphoneBlocked)throw Error("Microphone blocked by organizer");
      const transport=ownedTransport(peer,data.transportId,"send");
      const producer=await transport.produce({kind:data.kind,rtpParameters:data.rtpParameters,appData:{source:data.source,moderated:false}});
      try {active(peer);}catch(error){producer.close();throw error;}
      peer.producers.set(producer.id,producer);
      const entry={producer,peerId:peer.id,source:data.source};peer.room.producers.set(producer.id,entry);
      producer.observer.once("close",()=>{peer.producers.delete(producer.id);peer.room.producers.delete(producer.id);broadcast(peer.room,{event:"producerClosed",producerId:producer.id});});
      broadcast(peer.room,{event:"producerAdded",producer:producerInfo(entry)},peer.id);return {id:producer.id};
    }
    if(method==="consume"){
      const entry=peer.room.producers.get(data.producerId);
      if(!entry||entry.peerId===peer.id)throw Error("Producer unavailable");gate.requireSameRoom(peer.id,entry.peerId);
      if(peer.consumers.size>=24||[...peer.consumers.values()].some(c=>c.producerId===data.producerId))throw Error("Consumer limit");
      if(!peer.room.router.canConsume({producerId:data.producerId,rtpCapabilities:data.rtpCapabilities}))throw Error("Incompatible media");
      const transport=ownedTransport(peer,data.transportId,"receive"),consumer=await transport.consume({producerId:data.producerId,rtpCapabilities:data.rtpCapabilities,paused:true});
      try {active(peer);gate.requireSameRoom(peer.id,entry.peerId);}catch(error){consumer.close();throw error;}
      peer.consumers.set(consumer.id,consumer);
      const closed=()=>{peer.consumers.delete(consumer.id);send(peer,{event:"consumerClosed",consumerId:consumer.id});};
      consumer.on("producerclose",closed);consumer.observer.once("close",()=>peer.consumers.delete(consumer.id));
      consumer.on("producerpause",()=>send(peer,{event:"producerPaused",producerId:consumer.producerId}));
      consumer.on("producerresume",()=>send(peer,{event:"producerResumed",producerId:consumer.producerId}));
      return {id:consumer.id,producerId:consumer.producerId,kind:consumer.kind,rtpParameters:consumer.rtpParameters,producerPaused:consumer.producerPaused,peerId:entry.peerId,source:entry.source};
    }
    if(["resumeConsumer","closeConsumer"].includes(method)){
      const consumer=peer.consumers.get(data.consumerId);if(!consumer)throw Error("Unknown consumer");
      const entry=peer.room.producers.get(consumer.producerId);if(!entry)throw Error("Producer unavailable");gate.requireSameRoom(peer.id,entry.peerId);
      if(method==="closeConsumer")consumer.close();else await consumer.resume();return {};
    }
    if(["pauseProducer","resumeProducer","closeProducer"].includes(method)){
      const producer=peer.producers.get(data.producerId);if(!producer)throw Error("Unknown producer");
      if(method==="closeProducer")producer.close();
      else if(method==="pauseProducer")await producer.pause();
      else {if(producer.appData.moderated)throw Error("Organizer has muted this source");await producer.resume();}return {};
    }
    if(method==="moderateMicrophone"){
      gate.requireHost(peer.id,data.peerId);if(typeof data.muted!=="boolean")throw Error("Invalid moderation");
      const target=peers.get(data.peerId);if(!target)throw Error("Peer unavailable");
      target.microphoneBlocked=data.muted;
      for(const producer of target.producers.values())if(producer.appData.source==="microphone"){
        producer.appData.moderated=data.muted;if(data.muted)await producer.pause();
      }
      send(target,{event:"microphonePermission",muted:data.muted});return {};
    }
    if(method==="leave"){disconnect(peer);return {};}
    throw Error("Unknown method");
  }
  const server=createServer((request,response)=>{
    response.setHeader("Cache-Control","no-store");response.setHeader("X-Content-Type-Options","nosniff");
    if(request.method==="GET"&&request.url==="/health"){
      response.writeHead(healthy?200:503,{"Content-Type":"application/json"});response.end(JSON.stringify({status:healthy?"ready":"unavailable"}));
    }else {response.writeHead(404);response.end();}
  });
  server.headersTimeout=5000;server.requestTimeout=10000;
  const wss=new WebSocketServer({noServer:true,maxPayload:64*1024,perMessageDeflate:false});
  server.on("upgrade",(request,socket,head)=>{
    socket.on("error",()=>{});
    if(stopping||!healthy||request.url!=="/meeting"||!allowedOrigins.includes(request.headers.origin)||peers.size>=maxTotal+20){socket.destroy();return;}
    wss.handleUpgrade(request,socket,head,ws=>wss.emit("connection",ws));
  });
  wss.on("connection",socket=>{
    const peer={id:randomUUID(),socket,room:null,transports:new Map(),producers:new Map(),consumers:new Map(),
      authorizationTimer:null,queue:Promise.resolve(),pending:0,requests:0,period:Date.now(),alive:true,microphoneBlocked:false,entered:false,claims:null};
    peers.set(peer.id,peer);peer.authorizationTimer=setTimeout(()=>disconnect(peer,4401,"Join required"),5000);peer.authorizationTimer.unref();
    socket.on("error",()=>disconnect(peer,1011,"Connection error"));socket.on("close",()=>disconnect(peer));socket.on("pong",()=>{peer.alive=true;});
    socket.on("message",(raw,binary)=>{
      if(binary||peer.pending>=8){disconnect(peer,1008,"Invalid traffic");return;}
      if(Date.now()-peer.period>=10000){peer.period=Date.now();peer.requests=0;}
      if(++peer.requests>100){disconnect(peer,1008,"Request limit");return;}
      let message;try {message=JSON.parse(raw.toString());}catch {disconnect(peer,1008,"Invalid request");return;}
      if(!message||typeof message!=="object"||Array.isArray(message)||typeof message.method!=="string"||
        !(Number.isSafeInteger(message.id)||(typeof message.id==="string"&&message.id.length>0&&message.id.length<=64))){disconnect(peer,1008,"Invalid request");return;}
      peer.pending++;
      peer.queue=peer.queue.then(async()=>{
        if(peers.get(peer.id)!==peer)return;
        try {const result=await handle(peer,message);send(peer,{id:message.id,ok:true,data:result});}
        catch {send(peer,{id:message.id,ok:false,error:"request_denied"});}
      }).catch(()=>disconnect(peer,1011,"Connection error")).finally(()=>{peer.pending--;});
    });
  });
  try {
    for(let i=0;i<workerCount;i++){
      const instance=await createWorker({logLevel:"error"}),worker={instance,rooms:0};workers.push(worker);
      instance.once("died",()=>{healthy=false;for(const peer of [...peers.values()])if(peer.room?.worker===worker)disconnect(peer,1011,"Media service unavailable");});
    }
    await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,"127.0.0.1",resolve);});
  }catch(error){for(const worker of workers)worker.instance.close();throw error;}
  const heartbeat=setInterval(()=>{for(const peer of [...peers.values()]){
    if(!peer.alive){disconnect(peer,1001,"Connection lost");peer.socket.terminate();}else {peer.alive=false;peer.socket.ping();if(peer.entered){try{active(peer);void presence(peer,"seen").catch(()=>disconnect(peer,1011,"Attendance unavailable"));}catch{disconnect(peer,4401,"Authorization expired");}}}
  }},20000);heartbeat.unref();
  return {
    address:server.address(),
    state:()=>({rooms:rooms.size,connections:peers.size,healthy}),
    async close(){stopping=true;clearInterval(heartbeat);for(const peer of [...peers.values()]){disconnect(peer,1001,"Service stopping");peer.socket.terminate();}
      await new Promise(resolve=>wss.close(resolve));await new Promise(resolve=>server.close(resolve));await Promise.allSettled([...presenceWrites]);for(const worker of workers)worker.instance.close();},
  };
}
