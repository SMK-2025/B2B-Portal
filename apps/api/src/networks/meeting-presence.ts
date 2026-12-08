import {createHmac,timingSafeEqual} from "node:crypto";
export type MeetingPresence={version:1;sessionId:string;networkId:string;eventId:string;userId:string;membershipId:string;kind:"joined"|"seen"|"left";at:string};
export type MeetingPresenceSession={id:string;joinedAt:string|null;lastSeenAt:string;leftAt:string|null};
export function presencePayload(value:unknown):MeetingPresence {
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid presence");const v=value as Record<string,unknown>;
 if(v.version!==1||typeof v.sessionId!=="string"||!/^[a-f0-9-]{36}$/.test(v.sessionId)||!["networkId","eventId","userId","membershipId"].every(k=>typeof v[k]==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v[k] as string))||!["joined","seen","left"].includes(String(v.kind))||typeof v.at!=="string"||!Number.isFinite(Date.parse(v.at))||new Date(v.at).toISOString()!==v.at)throw Error("Invalid presence");
 return {version:1,sessionId:v.sessionId,networkId:v.networkId as string,eventId:v.eventId as string,userId:v.userId as string,membershipId:v.membershipId as string,kind:v.kind as MeetingPresence["kind"],at:v.at};
}
export function signPresence(value:MeetingPresence,key:string,timestamp=String(Math.floor(Date.now()/1000))){
 if(Buffer.byteLength(key)<32)throw Error("Dedicated presence secret required");
 return {timestamp,signature:createHmac("sha256",key).update(timestamp+"."+JSON.stringify(presencePayload(value))).digest("hex")};
}
export function verifyPresence(value:unknown,key:string,timestamp:string|undefined,signature:string|undefined,now=Date.now()){
 if(!timestamp||!/^\d{10}$/.test(timestamp)||!signature||!/^[a-f0-9]{64}$/.test(signature)||Math.abs(now-Number(timestamp)*1000)>120000)throw Error("Invalid presence signature");
 const payload=presencePayload(value),expected=signPresence(payload,key,timestamp).signature;
 if(!timingSafeEqual(Buffer.from(signature,"hex"),Buffer.from(expected,"hex"))||Date.parse(payload.at)>now+5000||now-Date.parse(payload.at)>86400000)throw Error("Invalid presence signature");return payload;
}
export function mergePresence(sessions:MeetingPresenceSession[],event:MeetingPresence){
 const next=sessions.map(s=>({...s}));let session=next.find(s=>s.id===event.sessionId);
 if(!session){if(next.length>=200)throw Error("Presence session limit");session={id:event.sessionId,joinedAt:null,lastSeenAt:event.at,leftAt:null};next.push(session);}
 if(event.kind==="joined"){if(session.joinedAt&&session.joinedAt!==event.at)throw Error("Conflicting join");session.joinedAt=event.at;}
 if(event.kind==="left")session.leftAt=session.leftAt&&session.leftAt<event.at?session.leftAt:event.at;
 if(event.at>session.lastSeenAt)session.lastSeenAt=event.at;
 if(session.joinedAt&&session.leftAt&&session.leftAt<session.joinedAt)throw Error("Invalid presence interval");return next;
}
export function onlinePresenceMinutes(sessions:MeetingPresenceSession[],eventEnd:string|null){
 const end=Date.parse(eventEnd||""),intervals=sessions.filter(s=>s.joinedAt).map(s=>[Date.parse(s.joinedAt!),Math.min(Date.parse(s.leftAt||s.lastSeenAt),Number.isFinite(end)?end+15*60000:Infinity)]).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&b>a).sort((a,b)=>a[0]-b[0]);
 let total=0,start=0,until=0;for(const [a,b]of intervals){if(a>until){total+=Math.max(0,until-start);start=a;until=b;}else until=Math.max(until,b);}return Math.floor((total+Math.max(0,until-start))/60000);
}
