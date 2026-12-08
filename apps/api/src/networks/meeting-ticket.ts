import {createHash, createPrivateKey, createPublicKey, randomUUID, sign, verify} from "node:crypto";

export type MeetingIdentity = {
  networkId: string; eventId: string; userId: string; membershipId: string;
  role: "host" | "participant";
};
export type MeetingTicket = MeetingIdentity & {
  version: 1; audience: "unternehmer-video"; issuedAt: number; expiresAt: number; nonce: string;
};
export const MEETING_TICKET_SECONDS = 90;
const identityFields = ["networkId","eventId","userId","membershipId"] as const;

function identityValid(value: MeetingIdentity) {
  return identityFields.every(key=>typeof value[key]==="string" && /^[A-Za-z0-9_-]{1,128}$/.test(value[key])) &&
    ["host","participant"].includes(value.role);
}
export function meetingRoomKey(identity: Pick<MeetingIdentity,"networkId"|"eventId">) {
  return createHash("sha256").update(JSON.stringify([identity.networkId,identity.eventId])).digest("hex");
}
export function signMeetingTicket(identity: MeetingIdentity, privatePem: string, now = Date.now()) {
  if (!identityValid(identity) || !Number.isFinite(now)) throw Error("Invalid meeting identity");
  const key=createPrivateKey(privatePem);
  if(key.asymmetricKeyType!=="ed25519") throw Error("An Ed25519 meeting key is required");
  const issuedAt=Math.floor(now/1000);
  const claims:MeetingTicket={...identity,version:1,audience:"unternehmer-video",issuedAt,
    expiresAt:issuedAt+MEETING_TICKET_SECONDS,nonce:randomUUID()};
  const payload=Buffer.from(JSON.stringify(claims)).toString("base64url");
  return {token:payload+"."+sign(null,Buffer.from(payload),key).toString("base64url"),
    expiresAt:new Date(claims.expiresAt*1000).toISOString(),roomKey:meetingRoomKey(identity)};
}
export function verifyMeetingTicket(token: string, publicPem: string, expected: Pick<MeetingIdentity,"networkId"|"eventId">, now=Date.now()):MeetingTicket {
  if(typeof token!=="string"||token.length>4096||!Number.isFinite(now))throw Error("Invalid meeting ticket");
  const chunks=token.split(".");
  if(chunks.length!==2||chunks.some(chunk=>!chunk||!/^[A-Za-z0-9_-]+$/.test(chunk)))throw Error("Invalid meeting ticket");
  const key=createPublicKey(publicPem),[payload,signature]=chunks;
  const sig=Buffer.from(signature,"base64url");
  if(key.asymmetricKeyType!=="ed25519"||sig.length!==64||!verify(null,Buffer.from(payload),key,sig))throw Error("Invalid meeting signature");
  const claims=JSON.parse(Buffer.from(payload,"base64url").toString("utf8")) as MeetingTicket;
  const current=Math.floor(now/1000);
  if(!claims || typeof claims!=="object" || !identityValid(claims) || claims.version!==1 ||
    claims.audience!=="unternehmer-video" || !Number.isSafeInteger(claims.issuedAt) || !Number.isSafeInteger(claims.expiresAt) ||
    claims.expiresAt-claims.issuedAt!==MEETING_TICKET_SECONDS || current>=claims.expiresAt || claims.issuedAt>current+5 ||
    typeof claims.nonce!=="string"||!/^[0-9a-f-]{36}$/.test(claims.nonce)||
    claims.networkId!==expected.networkId||claims.eventId!==expected.eventId)throw Error("Invalid meeting claims");
  return claims;
}
