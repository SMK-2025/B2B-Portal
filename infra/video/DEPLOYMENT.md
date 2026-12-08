# Video infrastructure — protected preparation

## Combined portal/chat verification, 2026-12-08 afternoon

- Homepage company band and approved heading are live at `91ba22b`; video releases must preserve that baseline.
- Private chat planning, explicit recipient acceptance, immediate room entry and a future countdown were exercised with the actual React components and NetworksService, using synthetic members and no production database or email.
- Both synthetic members joined the public self-hosted SFU from Chrome. Signed attendance events were durably queued on the server, delivered to the isolated API over the existing SSH command channel, verified, and acknowledged. Both records became present and both exit timestamps were recorded.
- An unrelated synthetic member was denied access. Private calls remained absent from public event lists, dashboard counts and initiator attendance statistics. No SSH forwarding restriction was weakened for this test.
- The temporary test services and local harness were stopped afterwards. This test is not a physical mobile-device test and does not prove capacity for 100 participants.
- Conservative initial capacity remains 20 participants per room, 40 total, three rooms, on the current single server. Do not describe larger capacity as tested.
- Dedicated production signing, callback and TURN credentials are generated separately from test material and stored encrypted for the Windows operator account. Do not upload `.private` or generated runtime material.
- Pre-release verification: 384 backend tests, 103 frontend tests, API type checks and the web production build passed. Final release/activation status must be checked separately.

## State on 2026-12-08

- DNS: `video.unternehmer-netzwerke.de`, A `85.215.236.53`, TTL 300.
- Separate Ubuntu server; existing Vercel/Railway portal untouched.
- Nginx terminates HTTPS; certificate issued by Let's Encrypt, expires 2027-03-08.
- `certbot.timer` enabled. Deploy hook validates and reloads Nginx after renewal.
- Signaling is restricted to loopback port 8098 behind `/meeting`.
- Service is NOT enabled persistently and production portal flags remain off.
- While the service is stopped, `/health` and `/meeting` deliberately return
  HTTP 503 with `{"status":"offline"}`. This does not indicate a portal outage.
- No production signing private key is installed on the media server.
- `tls-smoke.mjs` uses disposable in-memory keys and synthetic identities only;
  it starts a temporary service, exercises real HTTPS/WSS, then closes it.

## Verified

- HTTPS certificate validation and WSS upgrade.
- Rejected foreign Origins, credentials in query strings and invalid tickets.
- Two isolated synthetic networks over WSS, correct public ICE address.
- Existing public portal HTTP 200 and API health remained OK at revision
  `1301ad8cada82e2e271e2c9d85a88ac4fd399277`.
- IONOS inbound UDP 40000–40199 added, assigned only to 85.215.236.53;
  existing TCP rules unchanged. Rule confirmed active.
- Real Chrome WebRTC media flow via the public SFU, using browser-generated
  animated canvas + oscillator (not physical camera/microphone): both directions
  received audio/video. Example snapshots: A 29,764 audio bytes / 216,124 video
  bytes / 109 decoded frames; B 30,399 / 207,576 / 111; zero packet loss at snapshot.
- A third synthetic network saw only its own participant and no remote tracks.
- Leaving B removed B's remote media and reduced A's peer count to one.
- Test daemon and local harness stopped afterwards; no persistent media listener.
- Additional Chrome checks: a separate generated presentation track received
  109,369 bytes and decoded 71 frames, concurrently with camera/audio, with zero
  packet loss in the snapshot. Stopping presentation left camera/audio intact.
- Participant moderation was denied. Host mute removed the participant's
  microphone stream; restart while blocked was rejected. Host unmute did not
  restart capture; the participant explicitly restarted it successfully.
- Both browsers confirmed every local MediaStreamTrack was ended after leaving.
- After explicit user consent and browser device permission, physical camera and
  microphone were received in the second Chrome tab. Camera: 640×360, 2,044
  decoded frames, 8,056,248 bytes, 7,879 received packets and 4 lost at snapshot.
  Microphone: 336,155 bytes, 4,288 received packets, 3 lost. Both local capture
  sources were switched off immediately after measurement.
- Actual browser display capture subsequently received in the second tab:
  2560×1158, 1,994 decoded frames, 2,618,062 bytes, 2,935 received packets and one
  lost at snapshot. Capture was already active when the user reported no picker;
  no additional source was requested. Capture stopped, both test tabs closed,
  all local tracks confirmed ended, and temporary video service shut down.
  The selected display surface was not independently identified, and no content
  screenshot or recording was stored. Separate-device/mobile tests remain open.

## Still required before activation

- Tests from separate external devices/connections, including mobile browsers
  (completed real-device capture tests used two Chrome tabs on one computer).
- Self-hosted TURN fallback: tested, not enabled persistently. Coturn 4.6.1 installed
  from Ubuntu packages, service masked. Loopback-only TURN/TLS relay test delivered
  10/10 packets without loss. Template accepts TLS clients on TCP 5349 only,
  relays UDP only to the same server, uses short-lived backend-issued credentials
  and explicit allocation/bandwidth quotas. Public TCP 5349 was explicitly
  approved and added only to 85.215.236.53 on 2026-12-08. A real Chrome
  forced-relay test succeeded in both directions: selected candidate type `relay`,
  relay protocol `tls`, state `succeeded` for send and receive. The receiver
  measured audio (87,375 bytes), camera (227,056 bytes / 105 decoded frames),
  presentation (101,781 bytes / 56 frames), zero packet loss at snapshot.
  Windows TLS certificate/hostname verification succeeded with TLS 1.3.
  No public 3478 or relay-port exposure was needed for the single-server layout.
  The disposable TURN/SFU services were stopped and local test credentials
  removed afterwards; coturn.service remains masked.
- Measured capacity/load testing: do not advertise 100 participants as verified.
- Controlled end-to-end staging test of the combined portal deployment:
  signed video-server presence callbacks, persistent outbox/replay handling,
  attendance display, durable reminder receipts and rolling recurrence worker
  are implemented and covered by isolated tests, but not enabled live.
- Reviewed scoped deployment, without unrelated SEPA or draft website changes.

Never install production portal secrets or reuse test signing material in production.

## Portal implementation checks, 2026-12-08

- Follow-up compatibility review: the old prepared commit `f3db552` and
  `tmp/video-browser-upload` snapshot are obsolete and MUST NOT be published.
  New event-author permissions now remain initiator-only while both feature
  flags are off. Series creation/materialization/stop and internal room creation
  fail closed when disabled. Optional reminder-ledger initialization failure is
  isolated and does not abort portal startup. New regression tests cover this.
- Updated isolated verification: 372 API tests (61 files), 96 frontend tests,
  production and test API type checks passed. Live API remains at `1301ad8`;
  homepage, login, reset, registration and Cologne/Munich/Bremen pages returned
  HTTP 200. No live account, booking, email or meeting was changed by these tests.
- The updated production web build also passed with BOTH public feature flags
  enabled. Actual loopback HTTP checks of that build confirmed that media
  permissions expand only under `/portal/netzwerk/*`; homepage, login and account
  routes retain camera/microphone restrictions. Local server was stopped after
  the checks. Final internal-provider edit gate passed targeted regression tests
  and production API type check. This is not a combined live portal/video E2E test.
- GitHub browser login is valid as SMK-2025. CLI token is invalid; Windows
  credential manager has no usable stored GitHub login; GitHub connector rejects
  writes with 403. Browser branch `agent/video-release-20261208` exists at the
  unchanged live commit `1301ad8`, without uploaded video files. Public source
  upload remains awaiting explicit authorization; do not treat read-only testing
  approval as permission to publish the code.
- A separate release snapshot was constructed on live revision
  `1301ad8cada82e2e271e2c9d85a88ac4fd399277`, excluding the pending calendar-SEPA,
  registration, payment and homepage drafts. In that snapshot: 370 API tests
  (61 files), 95 frontend tests, both API type checks and the Next production
  build passed. Existing login and tenant-isolation regression tests passed.
- Updated SFU sources, compiled ticket/session/presence verification code,
  hardened systemd unit and certificate-renewal hook installed on the own server.
  All 10 worker/outbox tests passed as the restricted service user. Afterwards,
  video service remained disabled/inactive and coturn remained inactive.
  This preparation is not a public release or production activation.
- Final full run: 408 backend tests (64 files), 95 frontend tests, production
  web build and both API type checks passed.
- Video server: 10 worker/outbox tests passed on Ubuntu, with synthetic data and
  fake callback delivery only. No emails or production callbacks were sent.
- Real video lobby and attendance components tested at 320×568 and 390×844 in
  Chrome viewport emulation: no horizontal control overflow, long names wrap,
  online session details stay readable. This is not a physical mobile-device test.
- Production API/web deployment, production flags and SEPA remain unchanged.
- New deployment flags: `EVENT_AUTOMATION_ENABLED`,
  `NEXT_PUBLIC_EVENT_AUTOMATION_ENABLED`, `VIDEO_MEETINGS_ENABLED`,
  `NEXT_PUBLIC_VIDEO_MEETINGS_ENABLED`. All remain unset/off live.
- Required video callback credentials: dedicated `VIDEO_PRESENCE_SECRET` in API
  and video service, plus `VIDEO_PRESENCE_URL` and `VIDEO_PRESENCE_REQUIRED=true`
  on the video server. Never reuse the ticket-signing key.
- TURN credentials: dedicated `VIDEO_TURN_SECRET` in API/coturn;
  `VIDEO_TURN_ENABLED=true`, `VIDEO_TURN_REQUIRED=true` only after relay tests.
- Recurrence is explicit for new series only; old rhythm labels are not converted.
  Stopping cancels future occurrences without deleting RSVP or past records.
- Reminder receipts are claimed durably before provider handoff; ambiguous
  sends are retained as uncertain, not blindly duplicated after a restart.
