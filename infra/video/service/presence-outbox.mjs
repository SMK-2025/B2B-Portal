import {mkdir,readdir,open,rename,readFile,unlink} from "node:fs/promises";
import path from "node:path";
import {randomUUID} from "node:crypto";
import presenceAuth from "./auth/meeting-presence.js";
const {presencePayload,signPresence}=presenceAuth;
/** Durable callback queue; no recordings, addresses or portal credentials. */
export async function createPresenceOutbox({directory,url,secret,request=fetch}){
 const endpoint=new URL(url);if(endpoint.protocol!=="https:"||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||!endpoint.pathname.endsWith("/networks/video/presence")||Buffer.byteLength(secret)<32)throw Error("Invalid presence callback configuration");
 if(!path.isAbsolute(directory))throw Error("Absolute outbox path required");await mkdir(directory,{recursive:true,mode:0o700});
 let writing=Promise.resolve(),pumping=null,closed=false;
 async function flush(){
  if(pumping)return pumping;
  pumping=(async()=>{await writing;const files=(await readdir(directory)).filter(f=>/^[0-9]+-[a-f0-9-]+\.json$/.test(f)).sort().slice(0,200);
   for(const file of files){try{
    const body=presencePayload(JSON.parse(await readFile(path.join(directory,file),"utf8"))),signed=signPresence(body,secret);
    const response=await request(endpoint.href,{method:"POST",headers:{"content-type":"application/json","x-video-timestamp":signed.timestamp,"x-video-signature":signed.signature},body:JSON.stringify(body),signal:AbortSignal.timeout(8000),redirect:"error"});
    if(response.ok){await unlink(path.join(directory,file));continue;}
    if([400,403,404].includes(response.status)){await mkdir(path.join(directory,"review"),{recursive:true,mode:0o700});await rename(path.join(directory,file),path.join(directory,"review",file));continue;}
    break;
   }catch{break;}}
  })().finally(()=>{pumping=null;});return pumping;
 }
 const timer=setInterval(()=>void flush(),5000);timer.unref();
 return {
  async enqueue(value){if(closed)throw Error("Presence outbox closed");const body=presencePayload(value);
   const next=writing.then(async()=>{if((await readdir(directory)).length>=10000)throw Error("Presence outbox capacity reached");const filename=`${Date.now()}-${randomUUID()}.json`,temporary=path.join(directory,filename+".tmp");const file=await open(temporary,"wx",0o600);try{await file.writeFile(JSON.stringify(body));await file.sync();}finally{await file.close();}await rename(temporary,path.join(directory,filename));const folder=await open(directory,"r");try{await folder.sync();}finally{await folder.close();}});writing=next.catch(()=>{});await next;
  },flush,
  async close(){closed=true;clearInterval(timer);await writing;if(pumping)await pumping;},
 };
}
