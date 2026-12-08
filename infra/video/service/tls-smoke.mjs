// Isolated infrastructure test: disposable keys, synthetic identities, no portal data.
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {once} from "node:events";
import {WebSocket} from "ws";
import {createVideoService} from "./service.mjs";
import auth from "./auth/meeting-ticket.js";
const origin="https://video-test.example.invalid";
const keys=generateKeyPairSync("ed25519",{privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
const service=await createVideoService({publicKey:keys.publicKey,allowedOrigins:[origin],port:8098,mediaIp:"0.0.0.0",announcedAddress:"85.215.236.53",maxRooms:3,maxPerRoom:3,maxTotal:6});
const sockets=[];
async function connect(selectedOrigin=origin,path="/meeting"){
 const ws=new WebSocket(`wss://video.unternehmer-netzwerke.de${path}`,{origin:selectedOrigin,handshakeTimeout:6000});
 sockets.push(ws);await once(ws,"open");let id=0;
 return {ws,call(method,data={}){return new Promise((resolve,reject)=>{
  const callId=++id,timer=setTimeout(()=>{ws.off("message",listener);reject(Error("RPC timeout"));},6000);
  function listener(raw){const result=JSON.parse(raw);if(result.id!==callId)return;clearTimeout(timer);ws.off("message",listener);result.ok?resolve(result.data):reject(Error(result.error));}
  ws.on("message",listener);ws.send(JSON.stringify({id:callId,method,data}));
 });}};
}
async function join(networkId,userId){const c=await connect();const identity={networkId,eventId:"tls-test",userId,membershipId:`m-${userId}`,role:"participant"};const {token}=auth.signMeetingTicket(identity,keys.privateKey);await c.call("join",{token,...identity});return c;}
try{
 const response=await fetch("https://video.unternehmer-netzwerke.de/health");assert.equal(response.status,200);assert.deepEqual(await response.json(),{status:"ready"});
 await assert.rejects(connect("https://foreign.example.invalid"));
 await assert.rejects(connect(origin,"/meeting?token=forbidden"));
 const invalid=await connect();await assert.rejects(invalid.call("join",{token:"invalid",networkId:"a",eventId:"tls-test"}));assert.equal(service.state().rooms,0);
 const a=await join("network-a","user-a"),b=await join("network-a","user-b"),foreign=await join("network-b","user-c");
 assert.equal((await a.call("peers")).peers.length,2);assert.equal((await foreign.call("peers")).peers.length,1);
 const transport=await b.call("createTransport",{direction:"send"});assert.ok(transport.iceCandidates.length>0);assert.ok(transport.iceCandidates.every(c=>c.ip==="85.215.236.53"));
 console.log("PASS: public HTTPS, WSS, invalid Origin/path/ticket rejection, network isolation, announced media address");
}finally{for(const socket of sockets)socket.terminate();await service.close();}
