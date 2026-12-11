# LinkedIn: bestätigte erste Mitgliedszahlung

Separate account: 562594540. Direct API PURCHASE conversion: 33575313.
Post-click window: 30 days; view window: 1 day; last-touch single-campaign attribution.

The portal does not use a thank-you page or a SEPA setup success as proof of payment.
It reads positive paid calendar collections, or confirmed positive legacy payment records,
for NEW users who separately opted into LinkedIn attribution. Existing users, expansions,
free bookings and repeat monthly collections do not produce new acquisition events.

Only click UUID, opaque event ID, event timestamp and conversion rule ID leave the server.
No email hashes, names, IP, bank data, order IDs, company names or revenue values are sent.
The browser stores only an opaque token for 30 days; raw click UUID is in isolated server tables.
No Insight Tag is installed by this implementation. Public page/interaction measurement remains
in the existing consent-gated GA4/internal systems. Enhanced conversion tracking in LinkedIn
must be enabled to append li_fat_id to incoming ad links. Without that UUID no event is sent.

## Server configuration (never commit credentials)

- LINKEDIN_CAPI_TOKEN: sealed secret in the portal API service only.
- LINKEDIN_CAPI_ENABLED=true
- LINKEDIN_AD_ACCOUNT_ID=562594540
- LINKEDIN_PAID_CONVERSION_ID=33575313

Both account and rule are fixed and checked remotely before transmission. Other projects,
especially Rechtsfall-Check and hey-five, are not queried or modified. API version 202611.
Connection check only GETs the rule and cannot create payments or upload conversions.
No production fake payment/conversion is used to prove an actual acquisition.

## Reliability and retention

Separate additive un_linkedin_visits / un_linkedin_events tables. A leased outbox, unique
visit and stable per-new-user event ID prevent repeated uploads from counting twice.
Transient failures retry after 15 minutes. Unauthorized responses suspend uploads until
the connection is rechecked. Permanent validation failures and events older than 7 days
remain visible as requiring review. All click associations and outbox records cascade-delete
after 30 days even when sending is disabled. Browser withdrawal deletes the reachable
association and unsent events; already completed third-party transmissions cannot be undone.

Operator report: Reichweite & Nutzung → Messqualität. API endpoints status/check require
platform_admin; neither endpoint exposes credentials or raw click/member data. Status
distinguishes configured, remotely verified and accepted uploads from ad-attributed results.

## Before launch

1. Verify account billing and campaign draft/zero-spend state.
2. Associate rule with both homepage-feed and message ad sets.
3. Enable click UUID tagging in this account only.
4. Run all web/API tests and production builds, including consent/withdrawal and isolated
   mocked first-payment-to-outbox-to-LinkedIn upload flow (no real debit).
5. Deploy, verify public consent/legal pages and authenticated read-only connection check.
6. Expect LinkedIn activity to stay empty until an actual consented acquisition occurs.
