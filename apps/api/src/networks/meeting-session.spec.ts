import {generateKeyPairSync} from "node:crypto";
import {describe,it,expect} from "vitest";
import {MeetingSessions} from "./meeting-session";
import {signMeetingTicket,type MeetingIdentity} from "./meeting-ticket";
const keys=generateKeyPairSync("ed25519",{privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
const now=Date.parse("2026-12-08T12:00:00Z");
const identity:MeetingIdentity={networkId:"network-a",eventId:"event-a",userId:"user-a",membershipId:"member-a",role:"participant"};
const ticket=(data:Partial<MeetingIdentity>={},at=now)=>signMeetingTicket({...identity,...data},keys.privateKey,at).token;
describe("media session authorization gate",()=>{
 it("does not admit invalid or replayed tickets, even after disconnect",()=>{
  const gate=new MeetingSessions(keys.publicKey);const token=ticket();
  expect(()=>gate.join("bad","bad",identity,now)).toThrow();
  gate.join("socket-a",token,identity,now);
  expect(()=>gate.join("socket-b",token,identity,now)).toThrow(/used/);
  gate.leave("socket-a");expect(()=>gate.join("socket-b",token,identity,now)).toThrow(/used/);
 });
 it("requires fresh authorization and cannot switch identity, network or event on a live session",()=>{
  const gate=new MeetingSessions(keys.publicKey);gate.join("a",ticket(),identity,now);
  for(const changes of [{userId:"user-b"},{membershipId:"member-b"},{networkId:"network-b"},{eventId:"event-b"}])
    expect(()=>gate.refresh("a",ticket(changes,now+1000),now+1000)).toThrow();
  gate.refresh("a",ticket({},now+30000),now+30000);
  expect(gate.get("a",now+95000).userId).toBe("user-a");
  expect(()=>gate.get("a",now+120000)).toThrow(/expired/);
 });
 it("never exposes or moderates peers from a different network or occurrence",()=>{
  const gate=new MeetingSessions(keys.publicKey);
  gate.join("host",ticket({role:"host"}),identity,now);
  gate.join("member",ticket({userId:"user-b",membershipId:"member-b"}),identity,now);
  gate.join("foreign",ticket({networkId:"network-b",userId:"user-c"}),{...identity,networkId:"network-b"},now);
  gate.join("next-event",ticket({eventId:"event-b",userId:"user-d"}),{...identity,eventId:"event-b"},now);
  expect(gate.peers("host",now).map(p=>p.id)).toEqual(["host","member"]);
  expect(gate.requireHost("host","member",now).userId).toBe("user-b");
  expect(()=>gate.requireHost("member","host",now)).toThrow(/Organizer/);
  expect(()=>gate.requireHost("host","foreign",now)).toThrow(/Cross/);
  expect(()=>gate.requireSameRoom("host","next-event",now)).toThrow(/Cross/);
 });
 it("honors a signed role downgrade and immutable session identities",()=>{
  const gate=new MeetingSessions(keys.publicKey);gate.join("a",ticket({role:"host"}),identity,now);
  const session=gate.refresh("a",ticket({role:"participant"},now+1000),now+1000);
  expect(Object.isFrozen(session)).toBe(true);
  expect(()=>gate.requireHost("a","a",now+1000)).toThrow();
 });
 it("limits per-room and total load, rejects duplicate members and releases expired capacity",()=>{
  const gate=new MeetingSessions(keys.publicKey,1,2);gate.join("a",ticket(),identity,now);
  expect(()=>gate.join("duplicate",ticket(),identity,now)).toThrow(/already connected/);
  expect(()=>gate.join("b",ticket({userId:"user-b"}),identity,now)).toThrow(/capacity/);
  gate.join("other",ticket({eventId:"event-b"}),{...identity,eventId:"event-b"},now);
  expect(()=>gate.join("third",ticket({eventId:"event-c"}),{...identity,eventId:"event-c"},now)).toThrow(/capacity/);
  expect(()=>gate.join("fresh",ticket({},now+90000),identity,now+90000)).not.toThrow();
 });
});
