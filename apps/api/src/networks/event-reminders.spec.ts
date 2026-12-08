import {describe, it, expect} from "vitest";
import {dueEventReminder} from "./event-reminders";

const candidate = () => ({
  event: {id:"event", networkId:"network", type:"event", status:"published",
    startsAt:"2027-01-05T06:00:00Z", data:{reminderMinutes:[1440,30]}} as any,
  attendance: {eventId:"event",networkId:"network",userId:"user",response:"registered",
    createdAt:"2027-01-01T10:00:00Z"} as any,
  minutesBefore:30, now:new Date("2027-01-05T05:30:01Z"), canAccessEvent:true,
});

describe("targeted event reminder planning", () => {
  it("only plans explicitly enabled reminders for registered participants", () => {
    const c=candidate(); expect(dueEventReminder(c)?.userId).toBe("user");
    c.event.data={}; expect(dueEventReminder(c)).toBeNull();
    for (const response of ["declined","pending"]) {
      const c=candidate();c.attendance.response=response;expect(dueEventReminder(c)).toBeNull();
    }
  });
  it("rejects cross-network attendance and revoked access", () => {
    const c=candidate();c.attendance.networkId="other";expect(dueEventReminder(c)).toBeNull();
    c.attendance.networkId="network";c.canAccessEvent=false;expect(dueEventReminder(c)).toBeNull();
    c.canAccessEvent=true;c.attendance.eventId="other-event";expect(dueEventReminder(c)).toBeNull();
  });
  it("rejects cancelled, archived and draft events", () => {
    for (const status of ["draft","archived","completed"]) {
      const c=candidate();c.event.status=status;expect(dueEventReminder(c)).toBeNull();
    }
    const c=candidate();c.event.data.eventStatus="cancelled";expect(dueEventReminder(c)).toBeNull();
  });
  it("does not backfill missed reminders or mail late registrations", () => {
    const c=candidate();c.now=new Date("2027-01-05T05:35:00Z");expect(dueEventReminder(c)).toBeNull();
    c.now=new Date("2027-01-05T05:30:01Z");c.attendance.createdAt=c.now.toISOString();expect(dueEventReminder(c)).toBeNull();
    c.attendance.createdAt="2027-01-01T10:00:00Z";
    c.attendance.history=[{at:"2027-01-05T05:30:01Z",before:{response:"declined"},after:{response:"registered"}}];
    expect(dueEventReminder(c)).toBeNull();
  });
  it("generates stable deduplication keys scoped to occurrence, network and start time", () => {
    const c=candidate();const original=dueEventReminder(c)!.key;
    expect(dueEventReminder(c)!.key).toBe(original);
    c.attendance.userId="another-user";expect(dueEventReminder(c)!.key).not.toBe(original);
    c.attendance.userId="user";c.event.startsAt="2027-01-05T06:01:00Z";c.now=new Date("2027-01-05T05:31:00Z");
    expect(dueEventReminder(c)!.key).not.toBe(original);
  });
});
