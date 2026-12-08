import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {generateKeyPairSync} from "node:crypto";
import {WebSocket} from "ws";
import {createVideoService} from "./service.mjs";
import ticketAuth from "./auth/meeting-ticket.js";
const {signMeetingTicket}=ticketAuth;
const keys=generateKeyPairSync("ed25519",{privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
const origin="https://portal.example.invalid";
const identity={networkId:"network-a",eventId:"event-a",userId:"user-a",membershipId:"member-a",role:"participant"};
const token=(changes={},now=Date.now())=>signMeetingTicket({...identity,...changes},keys.privateKey,now).token;

async function setup(t,limits={}){
  const service=await createVideoService({publicKey:keys.publicKey,allowedOrigins:[origin],...limits});
  t.after(()=>service.close());return service;
}
async function client(service,options={}){
  const socket=new WebSocket(`ws://127.0.0.1:${service.address.port}${options.path||"/meeting"}`,{origin:options.origin||origin});
  const pending=new Map(),events=[];let next=1;
  socket.on("message",raw=>{const message=JSON.parse(raw.toString());
    if(message.id!==undefined){const call=pending.get(message.id);if(call){pending.delete(message.id);clearTimeout(call.timeout);message.ok?call.resolve(message.data):call.reject(Error(message.error));}}
    else events.push(message);
  });
  socket.on("close",()=>{for(const call of pending.values()){clearTimeout(call.timeout);call.reject(Error("Socket closed"));}pending.clear();});
  await once(socket,"open");
  return {socket,events,async call(method,data={}){
    const id=next++;return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{pending.delete(id);reject(Error("RPC timeout"));},5000);
      pending.set(id,{resolve,reject,timeout});socket.send(JSON.stringify({id,method,data}));
    });
  }};
}
async function join(service,changes={},at){
  const c=await client(service),claims={...identity,...changes};
  const joined=await c.call("join",{token:token(changes,at),networkId:claims.networkId,eventId:claims.eventId});
  return {...c,joined};
}
function audioParameters(capabilities,ssrc=11111111){
 const codec=capabilities.codecs.find(c=>c.mimeType==="audio/opus");
 return {codecs:[{mimeType:codec.mimeType,payloadType:codec.preferredPayloadType,clockRate:codec.clockRate,channels:2,parameters:{},rtcpFeedback:[]}],
   encodings:[{ssrc}],rtcp:{cname:"synthetic-test",reducedSize:true}};
}

test("loopback health, exact Origin and path validation",{timeout:15000},async t=>{
 const s=await setup(t);assert.equal(s.address.address,"127.0.0.1");
 assert.deepEqual(await (await fetch(`http://127.0.0.1:${s.address.port}/health`)).json(),{status:"ready"});
 await assert.rejects(client(s,{origin:"https://foreign.example.invalid"}));
 await assert.rejects(client(s,{path:"/meeting?token=forbidden"}));
 const c=await client(s);await assert.rejects(c.call("peers"));assert.equal(s.state().rooms,0);
});
test("attendance records only accepted server joins and persists a matching leave",{timeout:15000},async t=>{
 const events=[];const s=await setup(t,{presence:async event=>{events.push(event);}}),c=await client(s);
 await assert.rejects(c.call("join",{token:"invalid",networkId:"network-a",eventId:"event-a"}));assert.equal(events.length,0);
 await c.call("join",{token:token(),...identity});assert.equal(events.length,1);assert.equal(events[0].kind,"joined");assert.equal(events[0].userId,"user-a");
 c.socket.close();await once(c.socket,"close");await s.close();assert.equal(events[1].kind,"left");assert.equal(events[0].sessionId,events[1].sessionId);
});
test("rejects invalid and replayed authentication without allocating rooms",{timeout:15000},async t=>{
 const s=await setup(t),c=await client(s);
 await assert.rejects(c.call("join",{token:"not-a-ticket",networkId:"network-a",eventId:"event-a"}));
 assert.equal(s.state().rooms,0);
 const used=token();await c.call("join",{token:used,...identity});
 const other=await client(s);await assert.rejects(other.call("join",{token:used,...identity}));
 assert.equal(s.state().rooms,1);
});
test("real SFU transports are loopback-only and no room or producer leaks across networks",{timeout:15000},async t=>{
 const s=await setup(t,{workerCount:2});
 const a=await join(s),b=await join(s,{userId:"user-b",membershipId:"member-b"});
 const foreign=await join(s,{networkId:"network-b",userId:"user-c",membershipId:"member-c"});
 const send=await a.call("createTransport",{direction:"send"});
 assert.ok(send.iceCandidates.every(c=>c.ip==="127.0.0.1"));
 const produced=await a.call("produce",{transportId:send.id,kind:"audio",source:"microphone",rtpParameters:audioParameters(a.joined.rtpCapabilities)});
 const ownView=await b.call("peers"),foreignView=await foreign.call("peers");
 assert.equal(ownView.producers.length,1);assert.equal(foreignView.producers.length,0);assert.equal(foreignView.peers.length,1);
 const receive=await b.call("createTransport",{direction:"receive"});
 const consumed=await b.call("consume",{transportId:receive.id,producerId:produced.id,rtpCapabilities:b.joined.rtpCapabilities});
 assert.equal(consumed.peerId,a.joined.peerId);assert.equal(consumed.kind,"audio");
 await b.call("resumeConsumer",{consumerId:consumed.id});
 const foreignReceive=await foreign.call("createTransport",{direction:"receive"});
 await assert.rejects(foreign.call("consume",{transportId:foreignReceive.id,producerId:produced.id,rtpCapabilities:foreign.joined.rtpCapabilities}));
 await assert.rejects(b.call("closeProducer",{producerId:produced.id}));
 await assert.rejects(b.call("connectTransport",{transportId:send.id,dtlsParameters:send.dtlsParameters}));
 await a.call("closeProducer",{producerId:produced.id});
 assert.equal((await b.call("peers")).producers.length,0);
});
test("organizer moderation is same-room only and cannot be bypassed by recreating a microphone",{timeout:15000},async t=>{
 const s=await setup(t),host=await join(s,{role:"host"}),member=await join(s,{userId:"user-b",membershipId:"member-b"});
 const foreign=await join(s,{networkId:"network-b",userId:"user-c",membershipId:"member-c"});
 await assert.rejects(member.call("moderateMicrophone",{peerId:host.joined.peerId,muted:true}));
 await assert.rejects(host.call("moderateMicrophone",{peerId:foreign.joined.peerId,muted:true}));
 await host.call("moderateMicrophone",{peerId:member.joined.peerId,muted:true});
 const send=await member.call("createTransport",{direction:"send"});
 await assert.rejects(member.call("produce",{transportId:send.id,kind:"audio",source:"microphone",rtpParameters:audioParameters(member.joined.rtpCapabilities)}));
 await host.call("moderateMicrophone",{peerId:member.joined.peerId,muted:false});
 const producer=await member.call("produce",{transportId:send.id,kind:"audio",source:"microphone",rtpParameters:audioParameters(member.joined.rtpCapabilities)});
 await host.call("moderateMicrophone",{peerId:member.joined.peerId,muted:true});
 await assert.rejects(member.call("resumeProducer",{producerId:producer.id}));
});
test("camera and screen are separate video sources and close independently",{timeout:15000},async t=>{
 const s=await setup(t),a=await join(s),send=await a.call("createTransport",{direction:"send"});
 const codec=a.joined.rtpCapabilities.codecs.find(c=>c.mimeType==="video/VP8");
 const parameters=ssrc=>({codecs:[{mimeType:codec.mimeType,payloadType:codec.preferredPayloadType,clockRate:90000,parameters:{},rtcpFeedback:[]}],encodings:[{ssrc}],rtcp:{cname:"synthetic-video",reducedSize:true}});
 const camera=await a.call("produce",{transportId:send.id,kind:"video",source:"camera",rtpParameters:parameters(22222222)});
 const screen=await a.call("produce",{transportId:send.id,kind:"video",source:"screen",rtpParameters:parameters(33333333)});
 assert.deepEqual((await a.call("peers")).producers.map(p=>p.source).sort(),["camera","screen"]);
 await assert.rejects(a.call("produce",{transportId:send.id,kind:"video",source:"camera",rtpParameters:parameters(44444444)}));
 await assert.rejects(a.call("produce",{transportId:send.id,kind:"audio",source:"screen",rtpParameters:audioParameters(a.joined.rtpCapabilities,55555555)}));
 await a.call("closeProducer",{producerId:screen.id});assert.deepEqual((await a.call("peers")).producers.map(p=>p.id),[camera.id]);
});
test("expired grants close actual media and empty rooms instead of only hiding controls",{timeout:15000},async t=>{
 const s=await setup(t),a=await join(s,{},Date.now()-87000);
 await a.call("createTransport",{direction:"send"});
 const [code]=await once(a.socket,"close");assert.equal(code,4401);
 assert.equal(s.state().rooms,0);assert.equal(s.state().connections,0);
});
test("fresh signed authorization renews a connection but cannot switch member identity",{timeout:15000},async t=>{
 const s=await setup(t),a=await join(s);
 await assert.rejects(a.call("refresh",{token:token({userId:"someone-else"})}));
 await a.call("refresh",{token:token()});assert.equal((await a.call("peers")).peers[0].userId,"user-a");
 const closed=once(a.socket,"close");a.socket.close();await closed;
 assert.equal(s.state().rooms,0);
});
test("per-room capacity and media-resource limits remain enforced",{timeout:15000},async t=>{
 const s=await setup(t,{maxPerRoom:1,maxTotal:2,maxRooms:2});const a=await join(s);
 const b=await client(s);await assert.rejects(b.call("join",{token:token({userId:"user-b"}),...identity}));
 await a.call("createTransport",{direction:"send"});await assert.rejects(a.call("createTransport",{direction:"send"}));
 await assert.rejects(a.call("createTransport",{direction:"arbitrary"}));
});
