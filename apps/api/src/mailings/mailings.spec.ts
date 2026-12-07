import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";
import { MailingsService } from "./mailings.service";
import { MailingsController } from "./mailings.controller";
import { PortalStore } from "../core/portal.store";
import { AuthService } from "../auth/auth.service";
import { EmailService } from "../auth/email.service";
import { NetworksService } from "../networks/networks.service";
import { opaqueToken, tokenHash } from "../auth/password";
import {
  attributeMailingRegistration,
  attributeMailingVerification,
} from "./mailing-attribution";
import { parseMailingCsv } from "../../../web/src/app/lib/mailing-csv";
const evidence = {
  at: new Date(Date.now() - 60000).toISOString(),
  source: "Dokumentierte Formularfreigabe",
};
function setup() {
  const store = new PortalStore();
  const actor = {
    id: "owner",
    email: "owner@example.de",
    firstName: "Owner",
    lastName: "Test",
    accountRole: "platform_admin",
  };
  const auth = { authenticate: vi.fn(() => actor) } as unknown as AuthService;
  store.users.set(actor.id, {
    ...actor,
    accountRole: "platform_admin",
    passwordHash: "unused",
    emailVerifiedAt: evidence.at,
    createdAt: evidence.at,
  });
  const email = {
    sendCampaignMail: vi.fn(async () => {}),
  } as unknown as EmailService;
  const ns = new NetworksService(store, auth, email);
  const a = ns.create("owner", {
    name: "Unternehmernetzwerk Leverkusen",
    slug: "unternehmernetzwerkleverkusen",
  });
  const b = ns.create("owner", { name: "Anderes Netzwerk", slug: "anderes" });
  store.networks.get(a.id)!.status = "active";
  const service = new MailingsService(store, auth, email);
  function lead(tracking = true, marketing = true, network = a.id) {
    service.importLeads("owner", network, {
      rows: [
        {
          email: "lead@example.de",
          firstName: "Ada",
          company: "Test <script>",
        },
      ],
      ...(marketing ? { marketing: evidence } : {}),
      ...(tracking ? { tracking: evidence } : {}),
    });
    return [...store.mailingLeads.values()].find(
      (l) => l.networkId === network,
    )!;
  }
  function campaign() {
    return service.saveCampaign("owner", a.id, {
      name: "Erstes Mailing",
      recipientListId: service.list("owner", a.id).lists[0]?.id,
      subject: "Vernetzen in Leverkusen",
      body: "Guten Tag {{firstName}},\nunsere Einladung zum lokalen Netzwerken.",
    }).id;
  }
  async function send(id: string) {
    return service.sendBatch("owner", id, {
      confirmName: "Erstes Mailing",
      revision: 1,
      expectedCount: service.report("owner", id).eligible,
    });
  }
  return { store, actor, auth, email, service, a, b, lead, campaign, send };
}
beforeEach(() => {
  vi.stubEnv("PUBLIC_MAILING_API_URL", "https://api.example.de");
  vi.stubEnv("PUBLIC_WEB_URL", "https://b2b-matching.de");
  vi.stubEnv("SENDGRID_API_KEY", "test-not-real");
  vi.stubEnv("MAIL_FROM_EMAIL", "owner@example.de");
});
afterEach(() => vi.unstubAllEnvs());
describe("owner mailing system", () => {
  it("normalizes new and legacy editor copy without changing historical delivery data", () => {
    const s=setup();
    const id=s.service.saveCampaign("owner",s.a.id,{
      name:"Markenwechsel",subject:"B2B-Matching.de Einladung",
      body:"Kernkompetenz: B2B-Matching. Willkommen bei B2B Matching im Netzwerk.",
    }).id;
    const stored=s.store.mailingCampaigns.get(id)!;
    expect(stored.subject).toBe("unternehmer-netzwerke.de Einladung");
    expect(stored.body).not.toMatch(/B2B[ -]Matching/i);
    stored.subject="B2B Matching Einladung";
    stored.body="Kernkompetenz: B2B-Matching. Ein älterer gespeicherter Entwurf.";
    const deliveries=stored.deliveries;
    const revision=stored.revision;
    const campaign=s.service.list("owner",s.a.id).campaigns.find(c=>c.id===id)!;
    expect(campaign.subject).toBe("unternehmer-netzwerke.de Einladung");
    expect(campaign.body).not.toMatch(/B2B[ -]Matching/i);
    expect(stored.deliveries).toBe(deliveries);
    expect(stored.revision).toBe(revision);
  });
  it("keeps two 500-contact imports separate instead of addressing all 998 permitted contacts", () => {
    const s = setup();
    const first = s.service.importLeads("owner", s.a.id, {
      listName: "Köln 1",
      rows: Array.from({ length: 500 }, (_, i) => ({
        email: `first${i}@example.de`,
      })),
      marketing: evidence,
    });
    const second = s.service.importLeads("owner", s.a.id, {
      listName: "Köln 2",
      rows: Array.from({ length: 500 }, (_, i) => ({
        email: `second${i}@example.de`,
      })),
      marketing: evidence,
    });
    for (let i = 0; i < 2; i++)
      s.store.mailingSuppressions.set(tokenHash(`first${i}@example.de`), {
        at: evidence.at,
        reason: "recipient_unsubscribed",
      });
    const id = s.service.saveCampaign("owner", s.a.id, {
      recipientListId: second.listId,
      name: "Zweite Liste",
      subject: "Netzwerken in Köln",
      body: "Eine neue Einladung nur für die zweite Kontaktliste.",
    }).id;
    const workspace = s.service.list("owner", s.a.id);
    expect(workspace.leads).toHaveLength(1000);
    expect(workspace.lists.find((l) => l.id === first.listId)).toMatchObject({
      total: 500,
      blocked: 2,
      available: 498,
    });
    expect(workspace.lists.find((l) => l.id === second.listId)).toMatchObject({
      total: 500,
      blocked: 0,
      available: 500,
    });
    expect(s.service.report("owner", id).eligible).toBe(500);
    expect(() =>
      s.service.saveCampaign("owner", s.a.id, {
        name: "Ohne Auswahl",
        subject: "Kein Versand",
        body: "Ohne Kontaktlistenauswahl darf nichts zusammengewürfelt werden.",
      }),
    ).toThrow(/Kontaktliste/);
    (s.store as unknown as { hydrate(value: unknown): void }).hydrate(JSON.parse(s.store.snapshot()));
    expect(s.service.report("owner", id).eligible).toBe(500);
    expect(s.service.list("owner", s.a.id).lists).toHaveLength(2);
    expect(s.email.sendCampaignMail).not.toHaveBeenCalled();
  });
  it("retains overlapping list memberships without lifting a global unsubscribe or duplicating a contact", () => {
    const s = setup();
    const lead = s.lead();
    s.store.mailingSuppressions.set(tokenHash(lead.email), {
      at: evidence.at,
      reason: "recipient_unsubscribed",
    });
    const result = s.service.importLeads("owner", s.a.id, {
      listName: "Neue Liste",
      rows: [
        { email: lead.email },
        { email: lead.email },
        { email: "new@example.de" },
      ],
      marketing: evidence,
    });
    expect(result).toMatchObject({ imported: 1, duplicate: 1, blocked: 1 });
    expect(
      s.service.list("owner", s.a.id).lists.find((l) => l.id === result.listId),
    ).toMatchObject({ total: 2, blocked: 1, available: 1 });
    expect(lead.lists).toHaveLength(2);
    expect(s.store.mailingLeads.size).toBe(2);
  });
  it("rejects another network's list and preserves a sent mailing's original audience", async () => {
    const s = setup();
    s.lead();
    const id = s.campaign();
    await s.send(id);
    const result = s.service.importLeads("owner", s.a.id, {
      listName: "Weitere Liste",
      rows: [{ email: "new@example.de" }],
      marketing: evidence,
    });
    const copy = {
      id,
      revision: 1,
      name: "Erstes Mailing",
      subject: "Netzwerken in Leverkusen",
      body: "Diese ausreichend lange Nachricht darf ihre Liste nicht wechseln.",
    };
    expect(() =>
      s.service.saveCampaign("owner", s.a.id, {
        ...copy,
        recipientListId: result.listId,
      }),
    ).toThrow(/neues Mailing/);
    expect(() =>
      s.service.saveCampaign("owner", s.b.id, {
        ...copy,
        id: undefined,
        recipientListId: result.listId,
      }),
    ).toThrow(/nicht zu diesem Netzwerk/);
  });
  it("recovers old import boundaries and does not silently assign an unsent draft to all contacts", () => {
    const s = setup();
    s.lead();
    const lead = [...s.store.mailingLeads.values()][0];
    delete lead.lists;
    lead.createdAt = "2026-11-06T10:00:00Z";
    s.store.mailingLeads.set("legacy-second", {
      ...lead,
      id: "legacy-second",
      email: "later@example.de",
      createdAt: "2026-11-10T10:00:00Z",
    });
    const id = s.campaign();
    const campaign = s.store.mailingCampaigns.get(id)!;
    delete campaign.recipientListId;
    const lists = s.service.list("owner", s.a.id).lists;
    expect(lists).toHaveLength(2);
    expect(lists.every((l) => l.total === 1)).toBe(true);
    expect(s.service.report("owner", id).eligible).toBe(0);
    (s.store as unknown as { hydrate(value: unknown): void }).hydrate(JSON.parse(s.store.snapshot()));
    expect(s.service.list("owner", s.a.id).lists.map((l) => l.id)).toEqual(
      lists.map((l) => l.id),
    );
  });
  it("automatically continues approved recipients, survives reload and excludes later imports", async () => {
    const s = setup();
    s.service.importLeads("owner", s.a.id, {
      rows: Array.from({ length: 55 }, (_, i) => ({
        email: `auto${i}@example.de`,
      })),
      tracking: evidence,
      marketing: evidence,
    });
    const id = s.campaign();
    await s.service.startAutomatic("owner", id, {
      confirmName: "Erstes Mailing",
      revision: 1,
      expectedCount: 55,
    });
    expect(s.email.sendCampaignMail).not.toHaveBeenCalled();
    s.service.importLeads("owner", s.a.id, {
      rows: [{ email: "later@example.de" }],
      marketing: evidence,
    });
    await s.service.processAutomatic();
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(50);
    await s.service.processAutomatic();
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(50);
    (s.store as unknown as { hydrate(value: unknown): void }).hydrate(JSON.parse(s.store.snapshot()));
    const c = s.store.mailingCampaigns.get(id)!;
    c.automatic!.nextAt = new Date(Date.now() - 1).toISOString();
    for (const d of Object.values(c.deliveries))
      d.startedAt = new Date(Date.now() - 1_800_001).toISOString();
    await s.service.processAutomatic();
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(55);
    expect(c.automatic!.enabled).toBe(false);
    expect(s.service.report("owner", id).eligible).toBe(0);
  });
  it("stops automation on stop or edited copy and never resumes without a fresh approval", async () => {
    const s = setup();
    s.lead();
    const id = s.campaign();
    await expect(
      s.service.startAutomatic("owner", id, {
        confirmName: "Erstes Mailing",
        revision: 0,
        expectedCount: 1,
      }),
    ).rejects.toThrow();
    await s.service.startAutomatic("owner", id, {
      confirmName: "Erstes Mailing",
      revision: 1,
      expectedCount: 1,
    });
    await s.service.stopCampaign("owner", id);
    await s.service.processAutomatic();
    expect(s.email.sendCampaignMail).not.toHaveBeenCalled();
    await s.service.startAutomatic("owner", id, {
      confirmName: "Erstes Mailing",
      revision: 1,
      expectedCount: 1,
    });
    s.service.saveCampaign("owner", s.a.id, {
      id,
      revision: 1,
      name: "Neue Version",
      subject: "Neuer Betreff",
      body: "Ein neuer ausreichend langer Text für die Empfänger.",
    });
    await s.service.processAutomatic();
    expect(s.email.sendCampaignMail).not.toHaveBeenCalled();
    expect(s.store.mailingCampaigns.get(id)!.paused).toBe(true);
    expect(s.store.mailingCampaigns.get(id)!.automatic!.enabled).toBe(false);
  });
  it("keeps the automatic hourly cap and pauses safely on ambiguous provider outcomes", async () => {
    const s = setup();
    s.lead();
    const id = s.campaign();
    await s.service.startAutomatic("owner", id, {
      confirmName: "Erstes Mailing",
      revision: 1,
      expectedCount: 1,
    });
    vi.mocked(s.email.sendCampaignMail).mockRejectedValueOnce(
      new Error("timeout"),
    );
    await s.service.processAutomatic();
    expect(s.store.mailingCampaigns.get(id)!.paused).toBe(true);
    expect(s.store.mailingCampaigns.get(id)!.automatic!.enabled).toBe(false);
    await s.service.processAutomatic();
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(1);
  });
  it("stops a live batch after its in-flight handoff and resumes only explicitly", async () => {
    const s = setup();
    s.service.importLeads("owner", s.a.id, {
      rows: Array.from({ length: 3 }, (_, i) => ({
        email: `stop${i}@example.de`,
      })),
      tracking: evidence,
      marketing: evidence,
    });
    const id = s.campaign();
    let release!: () => void;
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    vi.mocked(s.email.sendCampaignMail).mockImplementationOnce(async () => {
      entered();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    const sending = s.send(id);
    await started;
    await s.service.stopCampaign("owner", id);
    await expect(s.service.resumeCampaign("owner", id)).rejects.toThrow(
      /Übergabe/,
    );
    release();
    expect(await sending).toMatchObject({
      submitted: 1,
      remaining: 2,
      paused: true,
    });
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(1);
    await expect(s.send(id)).rejects.toThrow(/gestoppt/);
    const restored = new PortalStore();
    (restored as unknown as { hydrate(value: unknown): void }).hydrate(JSON.parse(s.store.snapshot()));
    expect(restored.mailingCampaigns.get(id)?.paused).toBe(true);
    await s.service.resumeCampaign("owner", id);
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(1);
    expect((await s.send(id)).submitted).toBe(2);
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(3);
  });
  it("checks a stop arriving during reservation persistence before contacting the provider", async () => {
    const s = setup();
    s.lead();
    const id = s.campaign();
    vi.spyOn(s.store, "persist").mockImplementationOnce(async () => {
      await s.service.stopCampaign("owner", id);
    });
    expect(await s.send(id)).toMatchObject({
      submitted: 0,
      remaining: 1,
      paused: true,
    });
    expect(s.email.sendCampaignMail).not.toHaveBeenCalled();
    expect(
      Object.keys(s.store.mailingCampaigns.get(id)!.deliveries),
    ).toHaveLength(0);
  });
  it("limits stopping to the owner and the selected campaign", async () => {
    const s = setup();
    const id = s.campaign();
    const other = s.service.saveCampaign("owner", s.a.id, {
      name: "Zweites Mailing",
      subject: "Weiterer Betreff",
      body: "Ein weiterer ausreichend langer Text für dieses Mailing.",
    }).id;
    await s.service.stopCampaign("owner", id);
    expect(s.store.mailingCampaigns.get(other)?.paused).toBeUndefined();
    s.actor.accountRole = "member";
    await expect(s.service.stopCampaign("owner", other)).rejects.toThrow();
    await expect(s.service.resumeCampaign("owner", id)).rejects.toThrow();
  });
  it("limits all campaigns to 50 attempts per rolling half-hour and 100 per rolling hour", async () => {
    const s = setup();
    s.service.importLeads("owner", s.a.id, {
      rows: Array.from({ length: 150 }, (_, i) => ({
        email: `lead${i}@example.de`,
      })),
      tracking: evidence,
      marketing: evidence,
    });
    const id = s.campaign();
    expect((await s.send(id)).submitted).toBe(50);
    await expect(s.send(id)).rejects.toThrow("Halbstundenlimit");
    const second = s.service.saveCampaign("owner", s.a.id, {
      name: "Andere Kampagne",
      subject: "Weitere Einladung",
      body: "Ein weiterer ausreichend langer Einladungstext.",
    });
    await expect(
      s.service.sendBatch("owner", second.id, {
        confirmName: "Andere Kampagne",
        revision: 1,
        expectedCount: s.service.report("owner", second.id).eligible,
      }),
    ).rejects.toThrow("Halbstundenlimit");
    for (const delivery of Object.values(
      s.store.mailingCampaigns.get(id)!.deliveries,
    ))
      delivery.startedAt = new Date(Date.now() - 1_800_001).toISOString();
    expect((await s.send(id)).submitted).toBe(50);
    await expect(s.send(id)).rejects.toThrow("Stundenlimit");
    for (const delivery of Object.values(
      s.store.mailingCampaigns.get(id)!.deliveries,
    ))
      delivery.startedAt = new Date(Date.now() - 3_600_001).toISOString();
    expect((await s.send(id)).submitted).toBe(50);
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(150);
  });
  it("automatically completes 500 selected contacts in ten half-hour batches without the old daily cap", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-12T10:00:00Z"));
    try {
      const s = setup();
      s.service.importLeads("owner", s.a.id, {
        rows: Array.from({ length: 500 }, (_, i) => ({
          email: `full-list${i}@example.de`,
        })),
        tracking: { ...evidence, at: "2026-11-11T10:00:00Z" },
      });
      const id = s.campaign();
      await s.service.startAutomatic("owner", id, {
        confirmName: "Erstes Mailing",
        revision: 1,
        expectedCount: 500,
      });
      for (let batch = 0; batch < 10; batch++) {
        if (batch) vi.setSystemTime(Date.now() + 1_800_001);
        await s.service.processAutomatic();
        expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(
          (batch + 1) * 50,
        );
        if (batch === 5) (s.store as unknown as { hydrate(value: unknown): void }).hydrate(JSON.parse(s.store.snapshot()));
      }
      expect(s.service.report("owner", id).eligible).toBe(0);
      expect(s.store.mailingCampaigns.get(id)!.automatic!.enabled).toBe(false);
      expect(
        new Set(
          vi
            .mocked(s.email.sendCampaignMail)
            .mock.calls.map(([mail]) => mail.to),
        ).size,
      ).toBe(500);
    } finally {
      vi.useRealTimers();
    }
  });
  it.each([
    [
      "Unternehmernetzwerk-Leverkusen",
      "unternehmernetzwerkleverkusen",
      "#0723f2",
      "Leverkusen",
      "/Leverkusen",
    ],
    [
      "Unternehmernetzwerk Köln",
      "unternehmernetzwerkkoeln",
      "#c8102e",
      "Köln",
      "/Koeln",
    ],
    [
      "Unternehmernetzwerk Bonn",
      "unternehmernetzwerkbonn",
      "#008040",
      "Bonn",
      "/Bonn",
    ],
  ])(
    "personalizes the shared story and branding for %s",
    (name, slug, color, city, path) => {
      const s = setup();
      Object.assign(s.a, {
        name,
        slug,
        primaryColor: color,
        websiteUrl: "https://b2b-matching.de" + path,
      });
      const defaults = s.service.list("owner", s.a.id).defaults;
      const id = s.service.saveCampaign("owner", s.a.id, {
        name: "Lokales Storytelling",
        ...defaults,
      }).id;
      const preview = s.service.preview("owner", id);
      expect(preview.html).toContain(name);
      expect(preview.html).toContain(`bgcolor="${color}"`);
      expect(preview.html).toContain(`href="https://b2b-matching.de${path}"`);
      expect(preview.html).toContain(`network=${slug}`);
      expect(preview.html).toContain(
        "wie unkompliziert wünschen Sie sich Business-Netzwerken?",
      );
      expect(preview.html).not.toContain("<h1");
      expect(preview.html).not.toContain("{{");
      expect(preview.text).toContain(
        "Liebe Unternehmerinnen und Unternehmer, liebe Freunde des guten Netzwerkens,",
      );
      expect(preview.text).not.toContain("**");
      expect(preview.text).toContain("\n\n");
      expect(preview.html).not.toContain(
        "Datenschutz zu Mailings und Auswertung",
      );
      const customized = s.service.saveCampaign("owner", s.a.id, {
        name: "Ortsbezug",
        subject: "Neue Kontakte in {{city}}",
        body: "Guten Tag {{firstName}} {{lastName}},\n\nWillkommen in {{city}} bei {{networkName}}.",
      }).id;
      expect(s.service.preview("owner", customized).subject).toBe(
        "Neue Kontakte in " + city,
      );
      expect(s.email.sendCampaignMail).not.toHaveBeenCalled();
    },
  );
  it("ignores external or private landing targets and exposes only public raster logos", () => {
    const s = setup();
    s.a.websiteUrl = "https://foreign.example/Phishing";
    const id = s.campaign();
    expect(s.service.preview("owner", id).html).not.toContain(
      "foreign.example",
    );
    s.a.websiteUrl = "https://b2b-matching.de/portal";
    expect(s.service.preview("owner", id).html).toContain(
      "https://b2b-matching.de/Leverkusen",
    );
    s.a.logoUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC1kAAAAASUVORK5CYII=";
    expect(s.service.brandLogo(s.a.id).type).toBe("image/png");
    expect(s.service.preview("owner", id).html).toContain(
      "/images/unternehmer-netzwerke-logo.png",
    );
    // Tenant-owned club branding remains independent of the platform rebrand.
    s.a.slug = "bayer04leverkusen";
    expect(s.service.preview("owner", id).html).toContain(
      "/api/mailings/public/brand/" + s.a.id,
    );
    s.a.status = "draft";
    expect(() => s.service.brandLogo(s.a.id)).toThrow();
  });
  it("enforces owner-only access", () => {
    const s = setup();
    s.actor.accountRole = "user";
    expect(() => s.service.list("member", s.a.id)).toThrow(
      /Plattformbetreiber/,
    );
    expect(() => s.campaign()).toThrow();
  });
  it("isolates networks and deduplicates imports", () => {
    const s = setup();
    s.lead();
    s.lead();
    s.lead(true, true, s.b.id);
    expect(s.service.list("owner", s.a.id).leads).toHaveLength(1);
    expect(s.service.list("owner", s.b.id).leads).toHaveLength(1);
    const id = s.campaign();
    expect(() =>
      s.service.saveCampaign("owner", s.b.id, { id, revision: 1 }),
    ).toThrow();
  });
  it("allows operator-selected contacts without a separate marketing release and without inventing evidence", async () => {
    const s = setup();
    const lead = s.lead(true, false);
    const id = s.campaign();
    expect(s.service.report("owner", id).eligible).toBe(1);
    expect(lead.marketing).toBeUndefined();
    expect(s.email.sendCampaignMail).not.toHaveBeenCalled();
    await s.send(id);
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(1);
    const mail = vi.mocked(s.email.sendCampaignMail).mock.calls[0][0];
    expect(mail.html).toContain("/public/image/");
    expect(mail.html).toContain("/public/click/");
  });
  it("keeps optional tracking evidence independent of the removed marketing gate", () => {
    const s = setup();
    const lead = s.lead(true, false);
    expect(lead.marketing).toBeUndefined();
    expect(lead.tracking).toEqual(evidence);
  });
  it("makes all 500 imported contacts available without individual approval but still excludes suppressions", () => {
    const s = setup();
    s.service.importLeads("owner", s.a.id, {
      listName: "500 ohne Einzel-Freigabe",
      rows: Array.from({ length: 500 }, (_, i) => ({
        email: `lead${i}@example.de`,
      })),
    });
    const id = s.campaign();
    expect(s.service.report("owner", id).eligible).toBe(500);
    s.store.mailingSuppressions.set(tokenHash("lead0@example.de"), {
      at: evidence.at,
      reason: "recipient_unsubscribed",
    });
    expect(s.service.report("owner", id).eligible).toBe(499);
    expect(s.service.list("owner", s.a.id).lists[0]).toMatchObject({
      total: 500,
      available: 499,
      blocked: 1,
    });
    expect(s.email.sendCampaignMail).not.toHaveBeenCalled();
  });
  it("always instruments new mail without inventing historical consent evidence", async () => {
    const s = setup();
    const lead = s.lead(false);
    const id = s.campaign();
    await s.send(id);
    expect(lead.tracking).toBeUndefined();
    expect(s.email.sendCampaignMail).toHaveBeenCalledOnce();
    const mail = vi.mocked(s.email.sendCampaignMail).mock.calls[0][0];
    expect(mail.html).toContain("/public/image/");
    expect(mail.html).toContain("/public/click/");
    expect(s.service.report("owner", id).stats.trackingIncluded).toBe(1);
    const token = s.store.mailingCampaigns.get(id)!.deliveries[lead.id].token;
    s.service.image(token, false);
    s.service.click(token, "register", false);
    attributeMailingRegistration(s.store, token, lead.email, s.a.id, "new-user");
    attributeMailingVerification(s.store, "new-user");
    expect(s.service.report("owner", id).stats).toMatchObject({ opened: 1, clicked: 1, registered: 1, verified: 1 });
  });
  it("keeps automatic measurement independent of legacy consent fields", async () => {
    const s = setup();
    const lead = s.lead();
    const id = s.campaign();
    await s.service.startAutomatic("owner", id, {
      confirmName: "Erstes Mailing",
      revision: 1,
      expectedCount: 1,
    });
    lead.tracking = undefined;
    await s.service.processAutomatic();
    const campaign = s.store.mailingCampaigns.get(id)!;
    expect(campaign.paused).toBe(false);
    expect(campaign.automatic?.enabled).toBe(false);
    expect(campaign.automatic?.lastError).toBeUndefined();
    expect(s.email.sendCampaignMail).toHaveBeenCalledOnce();
    expect(s.service.report("owner", id).stats.trackingIncluded).toBe(1);
  });
  it("requires current confirmation, preserves sent versions and edits remaining recipients", async () => {
    const s = setup();
    s.lead();
    const id = s.campaign();
    await expect(
      s.service.sendBatch("owner", id, {
        confirmName: "wrong",
        revision: 1,
        expectedCount: 1,
      }),
    ).rejects.toThrow();
    await s.send(id);
    await s.send(id);
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(1);
    s.service.saveCampaign("owner", s.a.id, {
      id,
      revision: 1,
      name: "Aktualisierte Einladung",
      subject: "Neuer Betreff",
      body: "Dieser aktualisierte Text gilt nur für weitere Empfänger.",
    });
    const c = s.store.mailingCampaigns.get(id)!;
    expect(c.versions?.[0].revision).toBe(1);
    expect(Object.values(c.deliveries)[0].revision).toBe(1);
    s.service.importLeads("owner", s.a.id, {
      rows: [{ email: "next@example.de" }],
      marketing: evidence,
    });
    await expect(
      s.service.sendBatch("owner", id, {
        confirmName: c.name,
        revision: 1,
        expectedCount: 1,
      }),
    ).rejects.toThrow();
    await s.service.sendBatch("owner", id, {
      confirmName: c.name,
      revision: 2,
      expectedCount: s.service.report("owner", id).eligible,
    });
    // A separate import must never enlarge the recipients of this mailing.
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(1);
    expect(c.subject).toBe("Neuer Betreff");
  });
  it("keeps uncertain deliveries from automatic retries", async () => {
    const s = setup();
    s.lead();
    const id = s.campaign();
    vi.mocked(s.email.sendCampaignMail).mockRejectedValueOnce(
      new Error("timeout"),
    );
    expect((await s.send(id)).uncertain).toBe(1);
    await s.send(id);
    expect(s.email.sendCampaignMail).toHaveBeenCalledTimes(1);
  });
  it("fails closed when persistence fails before dispatch", async () => {
    const s = setup();
    s.lead();
    const id = s.campaign();
    vi.spyOn(s.store, "persist").mockRejectedValueOnce(new Error("db"));
    await expect(s.send(id)).rejects.toThrow("db");
    expect(s.email.sendCampaignMail).not.toHaveBeenCalled();
    expect(s.service.report("owner", id).eligible).toBe(0);
  });
  it("tracks fixed destinations and separates automated signals", async () => {
    const s = setup();
    const l = s.lead();
    const id = s.campaign();
    await s.send(id);
    const token = s.store.mailingCampaigns.get(id)!.deliveries[l.id].token;
    const url = s.service.click(token, "landing", false);
    expect(url).toBe(`https://b2b-matching.de/Leverkusen?ml=${token}`);
    s.service.click(token, "register", true);
    expect(() => s.service.click(token, "https://evil.test", false)).toThrow();
    expect(s.service.view(token, "/unrelated", false).recorded).toBe(false);
    s.service.view(token, "/Leverkusen", false);
    const r = s.service.report("owner", id).recipients[0];
    expect(r.landingClicks).toBe(1);
    expect(r.registerClicks).toBe(0);
    expect(r.automatedSignals).toBe(1);
    expect(r.views).toBe(1);
  });
  it("attributes registration only to the same email and network, once", async () => {
    const s = setup();
    const l = s.lead();
    const id = s.campaign();
    await s.send(id);
    const token = s.store.mailingCampaigns.get(id)!.deliveries[l.id].token;
    attributeMailingRegistration(
      s.store,
      token,
      "different@example.de",
      s.a.id,
      "u",
    );
    attributeMailingRegistration(s.store, token, l.email, s.b.id, "u");
    expect(s.service.report("owner", id).stats.registered).toBe(0);
    attributeMailingRegistration(s.store, token, l.email, s.a.id, "u");
    attributeMailingRegistration(s.store, token, l.email, s.a.id, "u");
    attributeMailingVerification(s.store, "u");
    attributeMailingVerification(s.store, "u");
    const events = s.service.report("owner", id).recipients[0].events;
    expect(events.filter((e) => e.kind === "registered")).toHaveLength(1);
    expect(events.filter((e) => e.kind === "verified")).toHaveLength(1);
  });
  it("applies unsubscribe across networks and stops all personal tracking", async () => {
    const s = setup();
    const l = s.lead();
    s.lead(true, true, s.b.id);
    const id = s.campaign();
    await s.send(id);
    const token = s.store.mailingCampaigns.get(id)!.deliveries[l.id].token;
    s.service.unsubscribe(token);
    s.service.image(token, false);
    s.service.click(token, "landing", false);
    expect(s.service.list("owner", s.b.id).leads[0].suppressed).toBe(true);
    expect(s.service.report("owner", id).recipients[0].imageRequests).toBe(0);
    expect(s.store.mailingSuppressions.has(tokenHash(l.email))).toBe(true);
  });
  it("renders safe preview with no personal tracking", () => {
    const s = setup();
    const id = s.service.saveCampaign("owner", s.a.id, {
      name: "Safe",
      subject: "Testmail",
      body: 'Ein Test mit <script>alert("x")</script> und genügend Text.',
    }).id;
    const p = s.service.preview("owner", id);
    expect(p.html).not.toContain("Datenschutz zu Mailings und Auswertung");
    expect(p.html).toContain("/datenschutz/mailings");
    expect(p.html).toContain("Keine weiteren Netzwerk-E-Mails erhalten");
    expect(p.html).not.toContain("Keine weiteren Werbe-E-Mails erhalten");
    expect(p.html).not.toContain("<script>");
    expect(p.html).toContain("&lt;script&gt;");
    expect(p.html).not.toContain("/public/image/");
    expect(p.html).not.toContain("/public/click/");
  });
  it("verifies raw-body webhook signatures and deduplicates provider events", async () => {
    const s = setup();
    const l = s.lead();
    const id = s.campaign();
    await s.send(id);
    const keys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    vi.stubEnv(
      "SENDGRID_EVENT_PUBLIC_KEY",
      keys.publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    );
    const timestamp = String(Math.floor(Date.now() / 1000));
    const raw = Buffer.from(
      JSON.stringify([
        {
          mailingCampaignId: id,
          mailingLeadId: l.id,
          event: "delivered",
          timestamp: Number(timestamp),
          sg_event_id: "one",
        },
      ]),
    );
    const signature = sign(
      "sha256",
      Buffer.concat([Buffer.from(timestamp), raw]),
      keys.privateKey,
    ).toString("base64");
    expect(() => s.service.webhook(raw, "invalid", timestamp)).toThrow();
    expect(() => s.service.webhook(raw, signature, "1000000000")).toThrow();
    s.service.webhook(raw, signature, timestamp);
    s.service.webhook(raw, signature, timestamp);
    expect(
      s.service
        .report("owner", id)
        .recipients[0].events.filter((e) => e.kind === "delivered"),
    ).toHaveLength(1);
  });
  it("survives store serialization and does not expose tokens in reports", async () => {
    const s = setup();
    const l = s.lead();
    const id = s.campaign();
    await s.send(id);
    const token = s.store.mailingCampaigns.get(id)!.deliveries[l.id].token;
    expect(s.store.snapshot()).toContain(token);
    expect(JSON.stringify(s.service.report("owner", id))).not.toContain(token);
  });
  it("reports opening signals and unsubscribe separately from delivery", async () => {
    const s = setup();
    const l = s.lead();
    const id = s.campaign();
    await s.send(id);
    const d = s.store.mailingCampaigns.get(id)!.deliveries[l.id];
    s.service.image(d.token, false);
    s.service.unsubscribe(d.token);
    const report = s.service.report("owner", id);
    expect(report.stats.opened).toBe(1);
    expect(report.stats.unsubscribed).toBe(1);
    expect(report.stats.delivered).toBe(0);
  });
  it("records whether measurement was included at sending, independently of later consent changes", async () => {
    const s = setup();
    const lead = s.lead();
    const id = s.campaign();
    await s.send(id);
    expect(s.service.report("owner", id).stats.trackingIncluded).toBe(1);
    lead.tracking = undefined;
    expect(s.service.report("owner", id).recipients[0].trackingIncluded).toBe(
      true,
    );
    const delivery = s.store.mailingCampaigns.get(id)!.deliveries[lead.id];
    delete delivery.trackingIncluded;
    expect(s.service.report("owner", id).stats.trackingUnknown).toBe(1);
    expect(s.service.report("owner", id).stats.trackingIncluded).toBe(0);
  });
  it("keeps historical untracked mail unmeasured even when lead metadata changes", async () => {
    const s = setup(); const l = s.lead(false); const id = s.campaign();
    await s.send(id);
    const d = s.store.mailingCampaigns.get(id)!.deliveries[l.id];
    d.trackingIncluded = false;
    l.tracking = evidence;
    s.service.image(d.token, false); s.service.click(d.token, "landing", false);
    attributeMailingRegistration(s.store, d.token, l.email, s.a.id, "old-user");
    expect(s.service.report("owner", id).stats).toMatchObject({ trackingExcluded: 1, opened: 0, clicked: 0, registered: 0 });
  });
  it("tracks fresh deliveries in old campaigns and survives storage reloads", async () => {
    const s = setup(); const l = s.lead(false); const id = s.campaign();
    s.store.mailingCampaigns.get(id)!.createdAt = new Date(Date.now() - 200 * 86400000).toISOString();
    await s.send(id);
    (s.store as unknown as { hydrate(value: unknown): void }).hydrate(JSON.parse(s.store.snapshot()));
    const d = s.store.mailingCampaigns.get(id)!.deliveries[l.id];
    s.service.image(d.token, false); s.service.click(d.token, "landing", false);
    attributeMailingRegistration(s.store, d.token, l.email, s.a.id, "fresh-user");
    attributeMailingVerification(s.store, "fresh-user");
    expect(s.service.report("owner", id).stats).toMatchObject({ trackingIncluded: 1, opened: 1, clicked: 1, registered: 1, verified: 1 });
  });
  it("refuses to hand over mail whose instrumentation is missing", async () => {
    const s = setup(); s.lead(false); const id = s.campaign();
    vi.spyOn(s.service as unknown as { render: () => object }, "render").mockReturnValue({ html: "broken", text: "broken" });
    await s.send(id);
    expect(s.email.sendCampaignMail).not.toHaveBeenCalled();
    expect(s.service.report("owner", id).stats.uncertain).toBe(1);
  });
  it("tests the real instrumentation separately without adding recipients or changing opt-out", async () => {
    const s = setup(); const l = s.lead(false); const id = s.campaign();
    await s.service.test("owner", id);
    const probe = s.store.mailingCampaigns.get(id)!.trackingTest!;
    expect(vi.mocked(s.email.sendCampaignMail).mock.calls[0][0]).toMatchObject({ to: s.actor.email });
    s.service.image(probe.delivery.token, false);
    s.service.click(probe.delivery.token, "landing", false);
    s.service.unsubscribe(probe.delivery.token);
    const report = s.service.report("owner", id);
    expect(report.trackingTest).toMatchObject({ opened: true, clicked: true, state: "submitted" });
    expect(report.recipients).toHaveLength(0);
    expect(report.eligible).toBe(1);
    expect(s.store.mailingLeads.size).toBe(1);
    expect(l.tracking).toBeUndefined();
    expect(s.store.mailingSuppressions.size).toBe(0);
    expect(JSON.stringify(report)).not.toContain(probe.delivery.token);
  });
  it("durably stores landing page signals before acknowledging them", async () => {
    const service = { view: vi.fn(() => ({ recorded: true })) };
    const store = { persist: vi.fn(async () => {}) };
    const controller = new MailingsController(service as unknown as MailingsService, store as unknown as PortalStore);
    await expect(controller.view({ token: opaqueToken(), path: "/Koeln" }, { method: "POST", headers: {} } as never)).resolves.toEqual({ recorded: true });
    expect(store.persist).toHaveBeenCalledOnce();
    store.persist.mockRejectedValueOnce(new Error("storage unavailable"));
    await expect(controller.view({ token: opaqueToken(), path: "/Koeln" }, { method: "POST", headers: {} } as never)).rejects.toThrow("storage unavailable");
  });
  it("acknowledges webhooks only after durable persistence", async () => {
    const service = { webhook: vi.fn(() => ({ accepted: true })) };
    const store = { persist: vi.fn(async () => {}) };
    const controller = new MailingsController(
      service as unknown as MailingsService,
      store as unknown as PortalStore,
    );
    await expect(
      controller.webhook(
        { rawBody: Buffer.from("[]") } as never,
        "signature",
        "timestamp",
      ),
    ).resolves.toEqual({ accepted: true });
    expect(store.persist).toHaveBeenCalledOnce();
    store.persist.mockRejectedValueOnce(new Error("storage unavailable"));
    await expect(
      controller.webhook(
        { rawBody: Buffer.from("[]") } as never,
        "signature",
        "timestamp",
      ),
    ).rejects.toThrow("storage unavailable");
  });
});
describe("CSV import", () => {
  it("handles semicolons, BOM, quotes, commas, and multi-line fields", () => {
    expect(
      parseMailingCsv(
        '\uFEFFE-Mail;Vorname;Firma\r\nada@example.de;Ada;"Firma; Nord"',
      )[0].company,
    ).toBe("Firma; Nord");
    expect(
      parseMailingCsv('email,company\na@example.de,"Zeile 1\nZeile 2"')[0]
        .company,
    ).toBe("Zeile 1\nZeile 2");
  });
  it("rejects missing addresses and malformed quotes", () => {
    expect(() => parseMailingCsv("Firma\nTest")).toThrow();
    expect(() => parseMailingCsv('email,firma\na@example.de,"offen')).toThrow();
  });
});
