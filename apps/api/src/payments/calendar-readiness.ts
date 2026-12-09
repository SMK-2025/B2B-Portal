let ready = false;
/** Fail closed for new bookings if the durable invoice ledger cannot initialize. */
export const calendarBillingReady = () => ready;
export function setCalendarBillingReady(value: boolean) { ready = value; }
