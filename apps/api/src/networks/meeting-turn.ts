import {createHash,createHmac} from "node:crypto";
/** Coturn REST credentials; shared secret never leaves the backend. */
export function meetingTurnServers(identity:{networkId:string;eventId:string;userId:string},until:number,now=Date.now()){
 if(process.env.VIDEO_TURN_ENABLED!=="true"){
  if(process.env.VIDEO_TURN_REQUIRED==="true")throw Error("Own TURN fallback is required");return [];
 }
 const secret=process.env.VIDEO_TURN_SECRET||"",signal=new URL(process.env.VIDEO_SIGNAL_URL||"");
 if(Buffer.byteLength(secret)<32||signal.protocol!=="wss:"||!Number.isFinite(until)||until<=now||until>now+26*3600000)throw Error("Invalid TURN configuration");
 const scope=createHash("sha256").update(JSON.stringify([identity.networkId,identity.eventId,identity.userId])).digest("hex").slice(0,32);
 const username=`${Math.ceil(until/1000)}:${scope}`,credential=createHmac("sha1",secret).update(username).digest("base64");
 return [{urls:[`turns:${signal.hostname}:5349?transport=tcp`],username,credential}];
}
