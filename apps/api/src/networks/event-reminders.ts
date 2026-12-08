import type {NetworkAttendanceRecord, NetworkContentRecord} from "../core/domain";

/** Planning only: no timers, persistence, network calls or email side effects. */
export const EVENT_REMINDER_OFFSETS = [1440, 30] as const;
export type EventReminderCandidate = {
  key: string;
  networkId: string;
  eventId: string;
  userId: string;
  startsAt: string;
  minutesBefore: number;
};

export function dueEventReminder(input: {
  event: NetworkContentRecord;
  attendance: NetworkAttendanceRecord;
  minutesBefore: number;
  now: Date;
  // The caller must re-evaluate canonical account, module and network access,
  // visibility and verified email immediately before claiming AND sending.
  canAccessEvent: boolean;
}): EventReminderCandidate | null {
  const {event, attendance, minutesBefore, now, canAccessEvent} = input;
  const privateVideo=event.data.kind==='member_chat_video';
  if (!canAccessEvent || event.type !== "event" ||
      !["published", "active"].includes(event.status) ||
      event.data.eventStatus === "cancelled" ||
      attendance.networkId !== event.networkId || attendance.eventId !== event.id ||
      attendance.response !== "registered" ||
      !(privateVideo?[60,0]:EVENT_REMINDER_OFFSETS).some(offset => offset === minutesBefore) ||
      (!privateVideo&&(!Array.isArray(event.data.reminderMinutes) ||
      !event.data.reminderMinutes.includes(minutesBefore)))) return null;

  const start = Date.parse(event.startsAt || ""), current = now.getTime();
  const due = start - minutesBefore * 60_000;
  if(privateVideo&&minutesBefore>0&&Date.parse(String(event.data.confirmedAt||''))>due)return null;
  // A short delivery window prevents stale catch-up emails after an outage.
  if (!Number.isFinite(start) || !Number.isFinite(current) ||
      (minutesBefore!==0&&current >= start) || current < due || current >= due + 5 * 60_000) return null;

  let registeredAt = attendance.createdAt;
  for (const change of attendance.history || []) {
    if (change.after.response === "registered" && change.before?.response !== "registered" &&
        Date.parse(change.at) > Date.parse(registeredAt)) registeredAt = change.at;
  }
  // A registration after the due time must not receive the missed reminder.
  if (!Number.isFinite(Date.parse(registeredAt)) || (minutesBefore!==0&&Date.parse(registeredAt) > due)) return null;
  return {
    key: JSON.stringify([event.networkId, event.id, attendance.userId, event.startsAt, minutesBefore,...(privateVideo?[Number(event.data.scheduleRevision)||1]:[])]),
    networkId: event.networkId, eventId: event.id, userId: attendance.userId,
    startsAt: event.startsAt!, minutesBefore,
  };
}
