import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { createHmac, timingSafeEqual } from "node:crypto";

export const STRIPE_VERSION = "2025-06-30.basil";
export const STRIPE_PORTAL_APP = "unternehmer-netzwerke";
export async function stripeRequest(path: string, fields?: Record<string, string>, key?: string): Promise<any> {
  if (!process.env.STRIPE_SECRET_KEY) throw new ServiceUnavailableException("Stripe ist noch nicht eingerichtet.");
  if (!/^\/[a-z_\/0-9?=&%.-]+$/i.test(path)) throw new Error("Invalid Stripe resource");
  const tagged=fields&&["/customers","/prices","/tax_rates","/subscription_schedules","/checkout/sessions"].includes(path)
    ?{...fields,"metadata[portal_app]":STRIPE_PORTAL_APP}:fields;
  try {
    const r = await fetch("https://api.stripe.com/v1" + path, {
      method: fields ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + process.env.STRIPE_SECRET_KEY,
        "Stripe-Version": STRIPE_VERSION, ...(fields ? {"Content-Type":"application/x-www-form-urlencoded"} : {}),
        ...(key ? {"Idempotency-Key":"un-sepa-v1-" + key} : {}) },
      ...(tagged ? {body: new URLSearchParams(tagged).toString()} : {}),
    });
    const value = await r.json();
    if (!r.ok) throw new Error("Stripe request failed");
    return value;
  } catch {
    // Neither raw provider responses nor credentials/IBANs belong in logs or UI.
    throw new ServiceUnavailableException("Stripe ist momentan nicht erreichbar. Es wurde keine erfolgreiche Zahlung bestätigt.");
  }
}
export function verifyStripeEvent(raw: Buffer | undefined, header: string | undefined, secret = process.env.STRIPE_WEBHOOK_SECRET, now = Date.now()) {
  if (!secret) throw new ServiceUnavailableException("Stripe-Rückmeldungen sind noch nicht eingerichtet.");
  if (!raw || raw.length > 1_000_000 || !header || header.length > 4096)
    throw new BadRequestException("Ungültige Zahlungsrückmeldung.");
  const parts = header.split(",").map(p=>p.trim().split("="));
  const timestamps = parts.filter(([k])=>k==="t");
  const timestamp = timestamps.length === 1 ? Number(timestamps[0][1]) : NaN;
  if (!Number.isSafeInteger(timestamp) || Math.abs(now / 1000 - timestamp) > 300)
    throw new BadRequestException("Abgelaufene Zahlungsrückmeldung.");
  const expected = createHmac("sha256",secret).update(String(timestamp)+".").update(raw).digest();
  if (!parts.some(([k,v])=>k==="v1" && /^[a-f0-9]{64}$/i.test(v || "") && timingSafeEqual(expected,Buffer.from(v,"hex"))))
    throw new BadRequestException("Ungültige Signatur.");
  try {
    const event=JSON.parse(raw.toString("utf8"));
    if(typeof event.id!=="string" || !event.id.startsWith("evt_") || typeof event.type!=="string" || typeof event.livemode!=="boolean" || !event.data?.object)
      throw new Error();
    const live=process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_") || process.env.STRIPE_SECRET_KEY?.startsWith("rk_live_");
    if(event.livemode !== !!live) throw new Error();
    return event;
  } catch { throw new BadRequestException("Unpassende Zahlungsrückmeldung."); }
}
export function stripeCheckoutUrl(value: unknown): string {
  const url = new URL(String(value));
  if(url.protocol!=="https:" || url.hostname!=="checkout.stripe.com" || url.username || url.password)
    throw new ServiceUnavailableException("Ungültige Stripe-Zahlungsseite.");
  return url.href;
}
