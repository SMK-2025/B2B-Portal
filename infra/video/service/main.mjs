import {readFileSync} from "node:fs";
import {isIP} from "node:net";
import {createVideoService} from "./service.mjs";
import {createPresenceOutbox} from "./presence-outbox.mjs";
if(process.env.VIDEO_SERVICE_ENABLED!=="true")throw Error("Video service has not been explicitly enabled");
if(!process.env.VIDEO_PUBLIC_KEY_FILE)throw Error("Video verification key is missing");
const publicMedia=process.env.VIDEO_PUBLIC_MEDIA_ENABLED==="true";
const announcedAddress=process.env.VIDEO_ANNOUNCED_ADDRESS;
if(process.env.VIDEO_PRESENCE_REQUIRED==="true"&&(!process.env.VIDEO_PRESENCE_URL||!process.env.VIDEO_PRESENCE_SECRET))throw Error("Durable attendance callback is required");
const outbox=process.env.VIDEO_PRESENCE_URL?await createPresenceOutbox({directory:"/var/lib/unternehmer-video/outbox",url:process.env.VIDEO_PRESENCE_URL,secret:process.env.VIDEO_PRESENCE_SECRET||""}):null;
if(publicMedia&&isIP(announcedAddress||"")!==4)throw Error("Public media requires an explicit IPv4 address");
const service=await createVideoService({
  publicKey:readFileSync(process.env.VIDEO_PUBLIC_KEY_FILE,"utf8"),
  allowedOrigins:String(process.env.VIDEO_ALLOWED_ORIGINS||"").split(",").map(s=>s.trim()).filter(Boolean),
  port:Number(process.env.VIDEO_LOCAL_PORT||8098),workerCount:Number(process.env.VIDEO_WORKERS||1),
  // Signaling always stays on loopback behind the same-host TLS reverse proxy.
  // Public UDP is a separate explicit opt-in, independent from portal activation.
  mediaIp:publicMedia?"0.0.0.0":"127.0.0.1",announcedAddress:publicMedia?announcedAddress:undefined,
  maxPerRoom:20,maxTotal:40,maxRooms:3,presence:outbox?event=>outbox.enqueue(event):undefined,
});
console.log(JSON.stringify({status:"ready",signalingHost:"127.0.0.1",port:service.address.port,publicMediaEnabled:publicMedia}));
let closing=false;
for(const signal of ["SIGTERM","SIGINT"])process.on(signal,async()=>{
  if(closing)return;closing=true;await service.close();await outbox?.close();process.exit(0);
});
