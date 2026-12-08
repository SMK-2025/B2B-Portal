import {describe,it,expect,vi,afterEach} from "vitest";
import {createHmac} from "node:crypto";
import {meetingTurnServers} from "./meeting-turn";
afterEach(()=>vi.unstubAllEnvs());
describe("self-hosted TURN credentials",()=>{
 const identity={networkId:"network",eventId:"event",userId:"user"},now=Date.parse("2026-12-08T12:00:00Z"),until=now+3600000;
 it("does not silently activate fallback or provide public third-party relay servers",()=>{vi.stubEnv("VIDEO_TURN_ENABLED","false");expect(meetingTurnServers(identity,until,now)).toEqual([]);vi.stubEnv("VIDEO_TURN_REQUIRED","true");expect(()=>meetingTurnServers(identity,until,now)).toThrow();});
 it("issues expiring scoped coturn credentials only for the same host as our WSS endpoint",()=>{
  const secret="synthetic-test-secret-longer-than-32-characters";vi.stubEnv("VIDEO_TURN_ENABLED","true");vi.stubEnv("VIDEO_TURN_SECRET",secret);vi.stubEnv("VIDEO_SIGNAL_URL","wss://video.example.invalid/meeting");
  const [server]=meetingTurnServers(identity,until,now);expect(server.urls).toEqual(["turns:video.example.invalid:5349?transport=tcp"]);expect(server.username.split(":")[0]).toBe(String(until/1000));expect(server.credential).toBe(createHmac("sha1",secret).update(server.username).digest("base64"));expect(server.username).not.toContain("user");expect(meetingTurnServers({...identity,networkId:"other"},until,now)[0].username).not.toBe(server.username);
 });
 it("rejects expired, excessive or insecure fallback configurations",()=>{
  vi.stubEnv("VIDEO_TURN_ENABLED","true");vi.stubEnv("VIDEO_TURN_SECRET","synthetic-test-secret-longer-than-32-characters");vi.stubEnv("VIDEO_SIGNAL_URL","wss://video.example.invalid/meeting");
  expect(()=>meetingTurnServers(identity,now,now)).toThrow();expect(()=>meetingTurnServers(identity,now+27*3600000,now)).toThrow();vi.stubEnv("VIDEO_TURN_SECRET","short");expect(()=>meetingTurnServers(identity,until,now)).toThrow();
 });
});
