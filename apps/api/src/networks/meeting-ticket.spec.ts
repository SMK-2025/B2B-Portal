import {generateKeyPairSync} from "node:crypto";
import {describe,it,expect} from "vitest";
import {meetingRoomKey,signMeetingTicket,verifyMeetingTicket} from "./meeting-ticket";
const keys=generateKeyPairSync("ed25519",{privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
const identity={networkId:"network-a",eventId:"event-a",userId:"user-a",membershipId:"member-a",role:"participant"} as const;
const now=Date.parse("2026-12-08T12:00:00Z");
describe("network-scoped short-lived video tickets",()=>{
 it("signs minimal identity without email, session or password and binds the exact room",()=>{
  const ticket=signMeetingTicket(identity,keys.privateKey,now);
  expect(verifyMeetingTicket(ticket.token,keys.publicKey,identity,now)).toMatchObject(identity);
  const body=JSON.parse(Buffer.from(ticket.token.split(".")[0],"base64url").toString());
  expect(Object.keys(body).sort()).toEqual(["audience","eventId","expiresAt","issuedAt","membershipId","networkId","nonce","role","userId","version"]);
  expect(ticket.expiresAt).toBe("2026-12-08T12:01:30.000Z");
  expect(()=>verifyMeetingTicket(ticket.token,keys.publicKey,{...identity,networkId:"network-b"},now)).toThrow();
  expect(()=>verifyMeetingTicket(ticket.token,keys.publicKey,{...identity,eventId:"event-b"},now)).toThrow();
 });
 it("rejects expired, future, malformed, tampered and foreign-signed tickets",()=>{
  const ticket=signMeetingTicket(identity,keys.privateKey,now).token;
  expect(()=>verifyMeetingTicket(ticket,keys.publicKey,identity,now+90_000)).toThrow();
  expect(()=>verifyMeetingTicket(ticket,keys.publicKey,identity,now-6_000)).toThrow();
  for(const bad of ["",ticket+".extra","x.y",ticket.split(".")[0]+".AAAA"])
    expect(()=>verifyMeetingTicket(bad,keys.publicKey,identity,now)).toThrow();
  const body=JSON.parse(Buffer.from(ticket.split(".")[0],"base64url").toString());body.role="host";
  const forged=Buffer.from(JSON.stringify(body)).toString("base64url")+"."+ticket.split(".")[1];
  expect(()=>verifyMeetingTicket(forged,keys.publicKey,identity,now)).toThrow();
  const other=generateKeyPairSync("ed25519");
  expect(()=>verifyMeetingTicket(ticket,other.publicKey.export({type:"spki",format:"pem"}).toString(),identity,now)).toThrow();
 });
 it("keeps room keys stable and collision-resistant between tenants and occurrences",()=>{
  expect(meetingRoomKey(identity)).toBe(meetingRoomKey(identity));
  expect(meetingRoomKey({...identity,networkId:"network-b"})).not.toBe(meetingRoomKey(identity));
  expect(meetingRoomKey({networkId:"ab",eventId:"c"})).not.toBe(meetingRoomKey({networkId:"a",eventId:"bc"}));
  expect(signMeetingTicket(identity,keys.privateKey,now).token).not.toBe(signMeetingTicket(identity,keys.privateKey,now).token);
 });
});
