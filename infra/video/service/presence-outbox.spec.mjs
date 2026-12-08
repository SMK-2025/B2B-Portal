import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readdir,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {createPresenceOutbox} from "./presence-outbox.mjs";
import auth from "./auth/meeting-presence.js";
test("presence queue survives restart, signs deliveries, retries outages and quarantines rejected messages",async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),"un-presence-test-")),secret="synthetic-test-secret-longer-than-32-bytes";
 const body={version:1,sessionId:randomUUID(),networkId:"n",eventId:"e",userId:"u",membershipId:"m",kind:"joined",at:new Date().toISOString()},config={directory,url:"https://api.example.invalid/api/networks/video/presence",secret};
 let queue;
 try{
  queue=await createPresenceOutbox({...config,request:async()=>{throw Error("Network unavailable");}});await queue.enqueue(body);await queue.flush();assert.equal((await readdir(directory)).filter(f=>f.endsWith(".json")).length,1);await queue.close();
  queue=await createPresenceOutbox({...config,request:async(_url,options)=>{assert.deepEqual(auth.verifyPresence(JSON.parse(options.body),secret,options.headers["x-video-timestamp"],options.headers["x-video-signature"]),body);return {ok:true,status:201};}});await queue.flush();assert.deepEqual(await readdir(directory),[]);await queue.close();
  queue=await createPresenceOutbox({...config,request:async()=>({ok:false,status:403})});await queue.enqueue(body);await queue.flush();assert.equal((await readdir(path.join(directory,"review"))).length,1);
 }finally{await queue?.close();await rm(directory,{recursive:true,force:true});}
});
