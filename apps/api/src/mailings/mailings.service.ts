import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  Logger,
  type OnModuleInit,
  type OnModuleDestroy,
} from "@nestjs/common";
import { randomUUID, createPublicKey, verify } from "node:crypto";
import { AuthService } from "../auth/auth.service";
import { EmailService } from "../auth/email.service";
import { opaqueToken, tokenHash } from "../auth/password";
import { PortalStore } from "../core/portal.store";
import { decodePublicImage } from "../networks/homepage-media";
import { cityNetwork } from "../networks/city-networks";
import {
  STORY_BODY,
  STORY_SUBJECT,
  cityFromNetwork,
  mailingBrandText,
  personalizeMail,
  plainMail,
  renderMailingTemplate,
} from "./mailing-template";
import { emailAddress, requiredText } from "../core/validation";
import { mailingLists } from "./mailing-lists";
import { deliveryTracks, withinMeasurementWindow } from "./mailing-measurement";
import type {
  MailingCampaign,
  MailingConsent,
  MailingDelivery,
  MailingEvent,
  MailingLead,
  MailingList,
} from "./mailing.types";

@Injectable()
export class MailingsService implements OnModuleInit, OnModuleDestroy {
  private readonly sending = new Set<string>();
  private retentionTimer?: ReturnType<typeof setInterval>;
  private automaticTimer?: ReturnType<typeof setInterval>;
  private automaticBusy = false;
  onModuleInit() {
    const sweep = async () => {
      let changed = false;
      for (const c of this.store.mailingCampaigns.values())
        for (const d of [...Object.values(c.deliveries), ...(c.trackingTest ? [c.trackingTest.delivery] : [])]) {
          const events = d.events.filter(
            (e) => Date.parse(e.at) > Date.now() - 180 * 86400000,
          );
          if (events.length !== d.events.length) {
            d.events = events;
            changed = true;
          }
        }
      if (changed) await this.store.persist();
    };
    const run = () =>
      void sweep().catch(() =>
        new Logger(MailingsService.name).error(
          "Mailing-Aufbewahrungsprüfung fehlgeschlagen.",
        ),
      );
    run();
    this.retentionTimer = setInterval(run, 3600000);
    this.retentionTimer.unref();
    this.automaticTimer = setInterval(() => {
      void this.processAutomatic().catch(() =>
        new Logger(MailingsService.name).error(
          "Automatischer Mailinglauf fehlgeschlagen.",
        ),
      );
    }, 15000);
    this.automaticTimer.unref();
  }
  onModuleDestroy() {
    if (this.retentionTimer) clearInterval(this.retentionTimer);
    if (this.automaticTimer) clearInterval(this.automaticTimer);
  }
  constructor(
    private readonly store: PortalStore,
    private readonly auth: AuthService,
    private readonly email: EmailService,
  ) {}
  private owner(authorization: string | undefined) {
    const user = this.auth.authenticate(authorization);
    if (user.accountRole !== "platform_admin")
      throw new ForbiddenException(
        "Nur der Plattformbetreiber hat Zugriff auf Mailings und Leads.",
      );
    return user;
  }
  private network(id: string) {
    const n = this.store.networks.get(id);
    if (!n) throw new NotFoundException("Netzwerk nicht gefunden.");
    return n;
  }
  private campaign(id: string) {
    const c = this.store.mailingCampaigns.get(id);
    if (!c) throw new NotFoundException("Mailing nicht gefunden.");
    return c;
  }
  private web() {
    const url = (
      process.env.PUBLIC_WEB_URL ||
      process.env.WEB_ORIGIN ||
      process.env.WEB_ORIGINS?.split(",")[0] ||
      "https://unternehmer-netzwerke.de"
    ).replace(/\/$/, "");
    if (!/^https:\/\//.test(url) && process.env.NODE_ENV === "production")
      throw new ServiceUnavailableException("Öffentliche Webadresse fehlt.");
    return url;
  }
  private api() {
    const url = (
      process.env.PUBLIC_MAILING_API_URL ||
      process.env.PUBLIC_API_URL ||
      (process.env.RAILWAY_PUBLIC_DOMAIN
        ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
        : "") ||
      ""
    ).replace(/\/$/, "");
    if (!/^https:\/\//.test(url))
      throw new ServiceUnavailableException(
        "PUBLIC_MAILING_API_URL für Tracking und Abmeldung konfigurieren.",
      );
    return url;
  }
  private consent(value: unknown): MailingConsent | undefined {
    if (!value) return undefined;
    const v = value as Record<string, unknown>;
    const date = Date.parse(String(v.at || ""));
    if (!Number.isFinite(date) || date > Date.now())
      throw new BadRequestException(
        "Bitte den tatsächlichen Zeitpunkt der Zustimmung angeben.",
      );
    return {
      at: new Date(date).toISOString(),
      source: requiredText(
        v.source,
        "Nachweis / Quelle der Zustimmung",
        5,
        1000,
      ),
    };
  }
  private suppressed(lead: MailingLead) {
    return this.store.mailingSuppressions.has(tokenHash(lead.email));
  }
  private lists(networkId: string) {
    const lists = mailingLists(
      [...this.store.mailingLeads.values()],
      networkId,
    );
    for (const list of lists) {
      const { leadIds, ...metadata } = list;
      for (const id of leadIds) {
        const lead = this.store.mailingLeads.get(id)!;
        if (!lead.lists?.length) lead.lists = [metadata];
      }
    }
    return lists;
  }
  private campaignListId(c: MailingCampaign) {
    if (c.recipientListId) return c.recipientListId;
    const previous = c.automatic?.recipientIds || Object.keys(c.deliveries);
    if (!previous.length) return undefined;
    const candidates = this.lists(c.networkId).filter((list) =>
      previous.every((id) => list.leadIds.includes(id)),
    );
    return candidates.length === 1 ? candidates[0].id : undefined;
  }
  list(authorization: string | undefined, networkId: string) {
    this.owner(authorization);
    this.network(networkId);
    return {
      lists: this.lists(networkId).map((list) => ({
        ...list,
        total: list.leadIds.length,
        blocked: list.leadIds.filter((id) =>
          this.suppressed(this.store.mailingLeads.get(id)!),
        ).length,
        available: list.leadIds.filter((id) => {
          const lead = this.store.mailingLeads.get(id)!;
          return !this.suppressed(lead);
        }).length,
      })),
      leads: [...this.store.mailingLeads.values()]
        .filter((l) => l.networkId === networkId)
        .map((l) => ({ ...l, suppressed: this.suppressed(l) })),
      campaigns: [...this.store.mailingCampaigns.values()]
        .filter((c) => c.networkId === networkId)
        .map((c) => ({
          id: c.id,
          recipientListId: this.campaignListId(c) || "",
          name: c.name,
          subject: mailingBrandText(c.subject),
          body: mailingBrandText(c.body),
          revision: c.revision,
          createdAt: c.createdAt,
          locked: this.sending.has(c.id),
          paused: !!c.paused,
          automatic: c.automatic
            ? {
                enabled: c.automatic.enabled,
                nextAt: c.automatic.nextAt,
                lastError: c.automatic.lastError,
              }
            : undefined,
          ...this.reportData(c),
        })),
      defaults: { subject: STORY_SUBJECT, body: STORY_BODY },
      readiness: {
        mail: !!(process.env.SENDGRID_API_KEY && process.env.MAIL_FROM_EMAIL),
        tracking: !!(
          process.env.PUBLIC_MAILING_API_URL ||
          process.env.PUBLIC_API_URL ||
          process.env.RAILWAY_PUBLIC_DOMAIN
        ),
        deliveryWebhook: !!process.env.SENDGRID_EVENT_PUBLIC_KEY,
      },
    };
  }
  importLeads(
    authorization: string | undefined,
    networkId: string,
    input: Record<string, unknown>,
  ) {
    this.owner(authorization);
    this.network(networkId);
    if (
      !Array.isArray(input.rows) ||
      input.rows.length > 500 ||
      !input.rows.length
    )
      throw new BadRequestException(
        "Bitte 1 bis 500 CSV-Zeilen pro Import übergeben.",
      );
    const marketing = this.consent(input.marketing),
      tracking = this.consent(input.tracking);
    const issues: string[] = [];
    let imported = 0,
      duplicate = 0,
      blocked = 0;
    const createdAt = new Date().toISOString();
    const list: MailingList = {
      id: randomUUID(),
      name: requiredText(
        input.listName || input.source || `Import ${createdAt.slice(0, 16)}`,
        "Listenname",
        1,
        200,
      ),
      source: String(input.source || "CSV-Import")
        .trim()
        .slice(0, 200),
      createdAt,
    };
    const existing = new Map(
      [...this.store.mailingLeads.values()]
        .filter((l) => l.networkId === networkId)
        .map((l) => [l.email, l]),
    );
    // Materialize legacy memberships before attaching another import to an old
    // contact; otherwise its original batch would be lost.
    const oldMemberships = new Map<string, MailingList[]>();
    for (const old of this.lists(networkId))
      for (const id of old.leadIds) {
        const { leadIds: _, ...meta } = old;
        oldMemberships.set(id, [...(oldMemberships.get(id) || []), meta]);
      }
    for (const [id, memberships] of oldMemberships) {
      const lead = this.store.mailingLeads.get(id)!;
      if (!lead.lists?.length) lead.lists = memberships;
    }
    const seen = new Set<string>();
    for (const [index, row] of input.rows.entries()) {
      try {
        if (!row || typeof row !== "object") throw new Error("Ungültige Zeile");
        const r = row as Record<string, unknown>,
          email = emailAddress(r.email);
        if (seen.has(email)) {
          duplicate++;
          continue;
        }
        seen.add(email);
        const prior = existing.get(email);
        if (prior)
          prior.lists = [
            ...(prior.lists?.length
              ? prior.lists
              : oldMemberships.get(prior.id) || []),
            list,
          ];
        if (this.store.mailingSuppressions.has(tokenHash(email))) {
          blocked++;
          continue;
        }
        if (prior) {
          duplicate++;
          continue;
        }
        const clean = (v: unknown) =>
          typeof v === "string" ? v.trim().slice(0, 200) : "";
        const now = new Date().toISOString();
        const lead: MailingLead = {
          lists: [list],
          id: randomUUID(),
          networkId,
          email,
          firstName: clean(r.firstName),
          lastName: clean(r.lastName),
          company: clean(r.company),
          source: clean(input.source || r.source || "CSV-Import"),
          ...(marketing ? { marketing } : {}),
          ...(tracking ? { tracking } : {}),
          createdAt: now,
          updatedAt: now,
        };
        this.store.mailingLeads.set(lead.id, lead);
        imported++;
      } catch {
        issues.push(`Zeile ${index + 2}: ungültige E-Mail-Adresse oder Daten.`);
      }
    }
    return {
      imported,
      duplicate,
      blocked,
      issues,
      listId: list.id,
      listName: list.name,
    };
  }
  updateLead(
    authorization: string | undefined,
    id: string,
    input: Record<string, unknown>,
  ) {
    this.owner(authorization);
    const lead = this.store.mailingLeads.get(id);
    if (!lead) throw new NotFoundException();
    const marketing = this.consent(input.marketing),
      tracking = this.consent(input.tracking);
    // Preserve historical evidence when the tracking-only editor omits it.
    if (input.marketing !== undefined) lead.marketing = marketing;
    lead.tracking = tracking;
    lead.updatedAt = new Date().toISOString();
    return { updated: true };
  }
  removeLead(authorization: string | undefined, id: string) {
    this.owner(authorization);
    if (this.sending.size)
      throw new BadRequestException("Bitte den laufenden Versand abwarten.");
    const lead = this.store.mailingLeads.get(id);
    if (!lead) throw new NotFoundException();
    this.store.mailingSuppressions.set(tokenHash(lead.email), {
      at: new Date().toISOString(),
      reason: "operator_deleted",
    });
    for (const c of this.store.mailingCampaigns.values())
      delete c.deliveries[id];
    this.store.mailingLeads.delete(id);
    return { removed: true };
  }
  saveCampaign(
    authorization: string | undefined,
    networkId: string,
    input: Record<string, unknown>,
  ) {
    this.owner(authorization);
    this.network(networkId);
    let campaign: MailingCampaign;
    if (input.id) {
      campaign = this.campaign(String(input.id));
      if (campaign.networkId !== networkId) throw new ForbiddenException();
      if (this.sending.has(campaign.id))
        throw new BadRequestException(
          "Der aktuelle Versandlauf läuft noch. Bitte danach bearbeiten.",
        );
      if (input.revision !== campaign.revision)
        throw new BadRequestException(
          "Mailing wurde zwischenzeitlich geändert.",
        );
    } else
      campaign = {
        id: randomUUID(),
        networkId,
        name: "",
        subject: "",
        body: "",
        createdAt: new Date().toISOString(),
        updatedAt: "",
        revision: 0,
        deliveries: {},
      };
    const name = requiredText(input.name, "Mailingname", 3, 150);
    const subject = mailingBrandText(requiredText(input.subject, "Betreff", 3, 180)).replace(
      /[\r\n]/g,
      " ",
    );
    const body = mailingBrandText(requiredText(input.body, "Mailtext", 30, 15000));
    const lists = this.lists(networkId);
    const requestedList =
      input.recipientListId === undefined
        ? this.campaignListId(campaign) ||
          (lists.length === 1 ? lists[0].id : "")
        : String(input.recipientListId);
    if (requestedList && !lists.some((list) => list.id === requestedList))
      throw new BadRequestException(
        "Diese Kontaktliste gehört nicht zu diesem Netzwerk.",
      );
    if (!requestedList && lists.length)
      throw new BadRequestException(
        "Bitte eine Kontaktliste für dieses Mailing auswählen.",
      );
    if (
      this.campaignListId(campaign) &&
      requestedList !== this.campaignListId(campaign) &&
      Object.keys(campaign.deliveries).length
    )
      throw new BadRequestException(
        "Für eine andere Kontaktliste bitte ein neues Mailing anlegen. Der bisherige Versandverlauf bleibt erhalten.",
      );
    if (input.id) {
      if (campaign.automatic?.enabled) {
        campaign.automatic.enabled = false;
        campaign.paused = true;
      }
      (campaign.versions ??= []).push({
        revision: campaign.revision,
        name: campaign.name,
        subject: campaign.subject,
        body: campaign.body,
        archivedAt: new Date().toISOString(),
      });
      for (const delivery of Object.values(campaign.deliveries))
        delivery.revision ??= campaign.revision;
    }
    Object.assign(campaign, {
      name,
      subject,
      body,
      recipientListId: requestedList || undefined,
    });
    campaign.revision++;
    campaign.updatedAt = new Date().toISOString();
    this.store.mailingCampaigns.set(campaign.id, campaign);
    return { id: campaign.id };
  }
  private targets(c: MailingCampaign) {
    const n = this.network(c.networkId),
      web = this.web();
    let landing: string | undefined;
    try {
      const url = new URL(n.websiteUrl || "");
      if (
        url.origin === new URL(web).origin &&
        /^\/[a-zA-Z0-9ÄÖÜäöüß_-]+\/?$/.test(url.pathname) &&
        !url.search &&
        !url.hash &&
        !/^\/(portal|registrieren|anmelden|passwort)/i.test(url.pathname)
      )
        landing = url.href;
    } catch {
      /* Without an own landing page, retain the network registration link. */
    }
    return {
      homepage: web + "/",
      landing:
        landing ||
        web +
          (n.slug === "unternehmernetzwerkleverkusen"
            ? "/Leverkusen"
            : n.slug === "unternehmernetzwerkkoeln"
              ? "/Koeln"
              : `/registrieren?network=${encodeURIComponent(n.slug)}`),
      register: web + `/registrieren?network=${encodeURIComponent(n.slug)}`,
    };
  }
  private eligible(c: MailingCampaign) {
    const listId = this.campaignListId(c);
    const ids = new Set(
      this.lists(c.networkId).find((list) => list.id === listId)?.leadIds || [],
    );
    // Previously approved automatic jobs retain their exact frozen audience.
    if (!listId && c.automatic?.enabled)
      for (const id of c.automatic.recipientIds) ids.add(id);
    return [...this.store.mailingLeads.values()].filter(
      (l) =>
        l.networkId === c.networkId &&
        ids.has(l.id) &&
        !this.suppressed(l) &&
        !c.deliveries[l.id],
    );
  }
  private render(
    c: MailingCampaign,
    lead: MailingLead,
    delivery?: MailingDelivery,
  ) {
    const n = this.network(c.networkId),
      targets = this.targets(c),
      api = delivery ? this.api() : "";
    const links = Object.fromEntries(
      Object.entries(targets).map(([kind, target]) => [
        kind,
        delivery && deliveryTracks(lead, delivery)
          ? `${api}/api/mailings/public/click/${delivery.token}/${kind}`
          : target,
      ]),
    ) as typeof targets;
    const unsubscribe = delivery
      ? `${api}/api/mailings/public/unsubscribe/${delivery.token}`
      : this.web() + "/datenschutz/unternehmen";
    const values = {
      firstName: lead.firstName || "",
      lastName: lead.lastName || "",
      company: lead.company || "",
      networkName: n.name,
      city: cityFromNetwork(n.name),
      launchOffer:
        n.settings.launchPromotion?.enabled &&
        n.settings.memberPaymentModel !== "network" &&
        n.settings.billingMode !== "cooperation_free" &&
        this.store.launchUsed(n.id) < n.settings.launchPromotion.limit
          ? `Vielleicht sind Sie sogar eines der ersten ${n.settings.launchPromotion.limit} Unternehmen, die das ${n.name} ${n.settings.launchPromotion.freeMonths} Monate kostenlos nutzen können.`
          : "Die aktuellen Konditionen sehen Sie transparent vor Abschluss Ihrer Registrierung.",
    };
    const body = personalizeMail(c.body, values);
    let logo = this.web() + "/images/unternehmer-netzwerke-logo.png";
    if (cityNetwork(n.slug)) {
      // Platform-owned city networks always use the current platform mark.
    } else if (decodePublicImage(n.logoUrl))
      logo =
        this.api() + "/api/mailings/public/brand/" + encodeURIComponent(n.id);
    else if (n.logoUrl === "/images/unternehmernetzwerk-koeln.svg")
      logo = this.web() + "/images/unternehmer-netzwerke-logo.png";
    else if (
      n.logoUrl &&
      /^\/images\/[a-zA-Z0-9_./-]+\.(?:png|jpe?g|webp)$/i.test(n.logoUrl) &&
      !n.logoUrl.includes("..")
    )
      logo = this.web() + n.logoUrl;
    const html = renderMailingTemplate({
      body,
      networkName: n.name,
      color: n.primaryColor,
      logo,
      web: this.web(),
      links,
      unsubscribe,
      pixel:
        delivery && deliveryTracks(lead, delivery)
          ? api + "/api/mailings/public/image/" + delivery.token + ".gif"
          : undefined,
    });
    return {
      subject: personalizeMail(c.subject, values).replace(/[\r\n]/g, " "),
      html,
      text:
        plainMail(body) +
        "\n\nNetzwerk kennenlernen: " +
        links.landing +
        "\nDirekt zur Teilnahmeanfrage: " +
        links.register +
        "\nunternehmer-netzwerke.de: " +
        links.homepage +
        "\n\nMedia Online Innovations Group, Inhaber Martin Kelm\nIm Weidenblech 25, 51371 Leverkusen\nAbmelden: " +
        unsubscribe +
        "\nDatenschutz: " +
        this.web() +
        "/datenschutz/mailings",
    };
  }
  brandLogo(id: string) {
    const network = this.network(id);
    const image =
      network.status === "active" ? decodePublicImage(network.logoUrl) : null;
    if (!image) throw new NotFoundException("Netzwerklogo nicht gefunden.");
    return image;
  }
  preview(authorization: string | undefined, id: string) {
    const actor = this.owner(authorization),
      c = this.campaign(id);
    return {
      ...this.render(c, {
        id: "preview",
        networkId: c.networkId,
        email: actor.email,
        firstName: "",
        lastName: "",
        company: "Ihr Unternehmen",
        source: "preview",
        createdAt: "",
        updatedAt: "",
      }),
      eligible: this.eligible(c).length,
      revision: c.revision,
    };
  }
  async test(authorization: string | undefined, id: string) {
    const actor = this.owner(authorization), c = this.campaign(id);
    const now = new Date().toISOString();
    const lead: MailingLead = { id: "__tracking_test", networkId: c.networkId,
      email: actor.email, firstName: "", lastName: "", company: "Tracking-Test",
      source: "Betreiber-Test", createdAt: now, updatedAt: now };
    const delivery: MailingDelivery = { trackingIncluded: true, token: opaqueToken(),
      revision: c.revision, state: "sending", startedAt: now, events: [] };
    c.trackingTest = { lead, delivery };
    const mail = this.render(c, lead, delivery);
    this.assertInstrumented(mail, delivery);
    await this.store.persist();
    try {
      await this.email.sendCampaignMail({ to: actor.email, ...mail,
        subject: "[Test] " + mail.subject,
        customArgs: { mailingCampaignId: id, mailingLeadId: lead.id, mailingTestToken: delivery.token } });
      delivery.state = "submitted";
      delivery.submittedAt = new Date().toISOString();
    } catch (error) {
      delivery.state = "uncertain";
      await this.store.persist();
      throw error;
    }
    await this.store.persist();
    return { sentTo: actor.email, html: mail.html };
  }
  private assertInstrumented(mail: { html: string; text: string }, delivery: MailingDelivery) {
    const base = this.api() + "/api/mailings/public/";
    if (!delivery.trackingIncluded || !mail.html.includes(base + "image/" + delivery.token + ".gif") ||
      ["homepage", "landing", "register"].some(kind =>
        !mail.html.includes(base + "click/" + delivery.token + "/" + kind) ||
        !mail.text.includes(base + "click/" + delivery.token + "/" + kind)))
      throw new ServiceUnavailableException("Tracking-Prüfung fehlgeschlagen. Diese Nachricht wurde nicht versendet.");
  }
  async stopCampaign(authorization: string | undefined, id: string) {
    const actor = this.owner(authorization);
    const c = this.campaign(id);
    c.paused = true;
    if (c.automatic) c.automatic.enabled = false;
    c.pausedAt = new Date().toISOString();
    this.store.activities.push({
      id: randomUUID(),
      matchId: null,
      organizationId: null,
      actorUserId: actor.id,
      type: "mailing.campaign.stopped",
      visibility: "platform_internal",
      data: { campaignId: id, networkId: c.networkId },
      createdAt: c.pausedAt,
    });
    await this.store.persist();
    return { paused: true, running: this.sending.has(id) };
  }
  async resumeCampaign(authorization: string | undefined, id: string) {
    this.owner(authorization);
    const c = this.campaign(id);
    if (this.sending.has(id))
      throw new BadRequestException(
        "Die laufende Übergabe wird noch beendet. Bitte kurz warten.",
      );
    c.paused = false;
    await this.store.persist();
    return { paused: false };
  }
  async startAutomatic(
    authorization: string | undefined,
    id: string,
    input: Record<string, unknown>,
  ) {
    const actor = this.owner(authorization),
      c = this.campaign(id);
    if (this.sending.has(id))
      throw new BadRequestException(
        "Bitte das Ende der laufenden Übergabe abwarten.",
      );
    if (c.automatic?.enabled)
      throw new BadRequestException("Automatischer Versand ist bereits aktiv.");
    if (
      input.confirmName !== c.name ||
      input.revision !== c.revision ||
      input.expectedCount !== this.eligible(c).length
    )
      throw new BadRequestException(
        "Bitte aktuellen Versandumfang prüfen und erneut freigeben.",
      );
    if (this.network(c.networkId).status !== "active")
      throw new BadRequestException("Netzwerk ist nicht aktiv.");
    this.api();
    if (!process.env.SENDGRID_API_KEY || !process.env.MAIL_FROM_EMAIL)
      throw new ServiceUnavailableException(
        "Mailversand ist noch nicht eingerichtet.",
      );
    const recipientIds = this.eligible(c).map((lead) => lead.id);
    if (!recipientIds.length)
      throw new BadRequestException(
        "Keine freigegebenen Empfänger mehr offen.",
      );
    c.paused = false;
    c.automatic = {
      enabled: true,
      approvedBy: actor.id,
      approvedRevision: c.revision,
      recipientIds,
      nextAt: new Date().toISOString(),
    };
    try {
      await this.store.persist();
    } catch (error) {
      c.automatic.enabled = false;
      c.paused = true;
      throw error;
    }
    return { automatic: true, remaining: recipientIds.length };
  }
  async processAutomatic() {
    if (
      this.automaticBusy ||
      this.sending.size ||
      !this.store.persistenceReady()
    )
      return;
    this.automaticBusy = true;
    try {
      const c = [...this.store.mailingCampaigns.values()]
        .filter(
          (c) =>
            c.automatic?.enabled &&
            !c.paused &&
            Date.parse(c.automatic.nextAt) <= Date.now(),
        )
        .sort((a, b) =>
          a.automatic!.nextAt.localeCompare(b.automatic!.nextAt),
        )[0];
      if (!c?.automatic) return;
      const auto = c.automatic;
      const actor = this.store.users.get(auto.approvedBy);
      if (
        !actor ||
        actor.accountRole !== "platform_admin" ||
        auto.approvedRevision !== c.revision ||
        this.network(c.networkId).status !== "active"
      ) {
        auto.enabled = false;
        c.paused = true;
        auto.lastError =
          "Automatik angehalten. Berechtigung, Netzwerkstatus oder Textversion bitte erneut prüfen.";
        await this.store.persist();
        return;
      }
      const scope = new Set(auto.recipientIds);
      if (!this.eligible(c).some((lead) => scope.has(lead.id))) {
        auto.enabled = false;
        await this.store.persist();
        return;
      }
      auto.nextAt = new Date(Date.now() + 1_800_000).toISOString();
      try {
        await this.store.persist();
        const result = await this.dispatchBatch(
          actor,
          c.id,
          {
            confirmName: c.name,
            revision: c.revision,
            expectedCount: this.eligible(c).length,
          },
          scope,
        );
        auto.lastError = undefined;
        if (result.uncertain) {
          auto.enabled = false;
          c.paused = true;
          auto.lastError =
            "Versandstatus unklar. Bitte vor dem Fortsetzen prüfen.";
        }
        if (!this.eligible(c).some((lead) => scope.has(lead.id)))
          auto.enabled = false;
        await this.store.persist();
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Versand konnte nicht fortgesetzt werden.";
        if (/limit|Versandlauf läuft/i.test(message)) {
          auto.nextAt = new Date(Date.now() + 60_000).toISOString();
          auto.lastError = message;
        } else {
          auto.enabled = false;
          c.paused = true;
          auto.lastError =
            "Automatik angehalten. Bitte Versandkonfiguration und Status prüfen.";
        }
        await this.store.persist();
      }
    } finally {
      this.automaticBusy = false;
    }
  }
  async sendBatch(
    authorization: string | undefined,
    id: string,
    input: Record<string, unknown>,
  ) {
    const actor = this.owner(authorization);
    if (this.campaign(id).automatic?.enabled)
      throw new BadRequestException(
        "Automatischer Versand ist aktiv. Bitte zuerst stoppen.",
      );
    return this.dispatchBatch(actor, id, input);
  }
  private async dispatchBatch(
    actor: { id: string },
    id: string,
    input: Record<string, unknown>,
    scope?: Set<string>,
  ) {
    const c = this.campaign(id),
      n = this.network(c.networkId);
    if (c.paused)
      throw new BadRequestException(
        "Mailing ist gestoppt. Vor einem weiteren Versand ausdrücklich fortsetzen.",
      );
    this.api();
    if (!process.env.SENDGRID_API_KEY || !process.env.MAIL_FROM_EMAIL)
      throw new ServiceUnavailableException(
        "Mailversand ist noch nicht eingerichtet.",
      );
    if (n.status !== "active")
      throw new BadRequestException("Netzwerk ist nicht aktiv.");
    if (
      input.confirmName !== c.name ||
      input.revision !== c.revision ||
      input.expectedCount !== this.eligible(c).length
    )
      throw new BadRequestException(
        "Bitte aktuellen Versandumfang prüfen und erneut freigeben.",
      );
    if (this.sending.size)
      throw new BadRequestException("Ein Versandlauf läuft bereits.");
    // Persisted attempts across ALL networks/campaigns count, including uncertain
    // provider outcomes. A sliding window prevents a double burst at the hour.
    const attempts = [...this.store.mailingCampaigns.values()]
      .flatMap((campaign) => Object.values(campaign.deliveries))
      .map((delivery) => Date.parse(delivery.startedAt));
    const now = Date.now();
    const startedInHour = attempts.filter((at) => at > now - 3_600_000).length;
    const startedInHalfHour = attempts.filter(
      (at) => at > now - 1_800_000,
    ).length;
    if (startedInHour >= 100)
      throw new BadRequestException(
        "Stundenlimit erreicht: maximal 100 Mailing-E-Mails innerhalb von 60 Minuten. Der automatische Versand wartet auf das nächste freie Zeitfenster.",
      );
    if (startedInHalfHour >= 50)
      throw new BadRequestException(
        "Halbstundenlimit erreicht: maximal 50 Mailing-E-Mails innerhalb von 30 Minuten. Der automatische Versand wartet auf das nächste freie Zeitfenster.",
      );
    const rows = this.eligible(c)
      .filter((lead) => !scope || scope.has(lead.id))
      .slice(0, Math.min(50 - startedInHalfHour, 100 - startedInHour));
    this.sending.add(id);
    let submitted = 0,
      uncertain = 0;
    try {
      for (const lead of rows) {
        if (c.paused) break;
        if (this.suppressed(lead)) continue;
        const d: MailingDelivery = {
          trackingIncluded: true,
          revision: c.revision,
          token: opaqueToken(),
          state: "sending",
          startedAt: new Date().toISOString(),
          events: [],
        };
        c.deliveries[lead.id] = d;
        await this.store.persist();
        // A stop can arrive while the reservation is being persisted. No provider
        // request has started yet, so release this recipient for a later run.
        if (c.paused) {
          delete c.deliveries[lead.id];
          await this.store.persist();
          break;
        }
        try {
          const mail = this.render(c, lead, d);
          this.assertInstrumented(mail, d);
          await this.email.sendCampaignMail({
            to: lead.email,
            ...mail,
            customArgs: { mailingCampaignId: c.id, mailingLeadId: lead.id },
            unsubscribe: `${this.api()}/api/mailings/public/unsubscribe/${d.token}`,
          });
          d.state = "submitted";
          d.submittedAt = new Date().toISOString();
          submitted++;
        } catch {
          d.state = "uncertain";
          d.error =
            "Versandstatus unklar oder Anbieter hat abgelehnt. Kein automatischer Neuversand.";
          uncertain++;
        }
        await this.store.persist();
      }
      this.store.activities.push({
        id: randomUUID(),
        matchId: null,
        organizationId: null,
        actorUserId: actor.id,
        type: "mailing.batch.submitted",
        visibility: "platform_internal",
        data: { campaignId: id, networkId: c.networkId, submitted, uncertain },
        createdAt: new Date().toISOString(),
      });
      return {
        submitted,
        uncertain,
        remaining: this.eligible(c).length,
        paused: !!c.paused,
      };
    } finally {
      this.sending.delete(id);
    }
  }
  private reportData(c: MailingCampaign) {
    for (const d of Object.values(c.deliveries))
      d.events = d.events.filter(
        (e) => Date.parse(e.at) > Date.now() - 180 * 86400000,
      );
    const recipients = Object.entries(c.deliveries).map(([leadId, d]) => {
      const lead = this.store.mailingLeads.get(leadId);
      const count = (kind: MailingEvent["kind"], link?: string) =>
        d.events.filter(
          (e) => e.kind === kind && (!link || e.link === link) && !e.automated,
        ).length;
      return {
        leadId,
        email: lead?.email || "Gelöscht",
        company: lead?.company || "",
        state: d.state,
        submittedAt: d.submittedAt || null,
        error: d.error,
        tracking: !!lead && deliveryTracks(lead, d) && !this.suppressed(lead),
        trackingIncluded: d.trackingIncluded ?? null,
        suppressed: lead ? this.suppressed(lead) : true,
        imageRequests: count("image"),
        homepageClicks: count("click", "homepage"),
        landingClicks: count("click", "landing"),
        registerClicks: count("click", "register"),
        views: count("view"),
        registered: count("registered") > 0,
        verified: count("verified") > 0,
        delivered: count("delivered") > 0,
        bounced: count("bounce") > 0,
        dropped: count("dropped") > 0,
        deferred: count("deferred") > 0,
        spamReported: count("spamreport") > 0,
        unsubscribed:
          !!lead &&
          this.store.mailingSuppressions.get(tokenHash(lead.email))?.reason ===
            "recipient_unsubscribed",
        automatedSignals: d.events.filter((e) => e.automated).length,
        events: d.events,
      };
    });
    return {
      eligible: this.eligible(c).length,
      trackingTest: c.trackingTest ? {
        email: c.trackingTest.lead.email,
        state: c.trackingTest.delivery.state,
        sentAt: c.trackingTest.delivery.submittedAt || c.trackingTest.delivery.startedAt,
        delivered: c.trackingTest.delivery.events.some(e => e.kind === "delivered"),
        opened: c.trackingTest.delivery.events.some(e => e.kind === "image" && !e.automated),
        clicked: c.trackingTest.delivery.events.some(e => e.kind === "click" && !e.automated),
      } : null,
      stats: {
        submitted: recipients.filter((r) => r.state === "submitted").length,
        trackingIncluded: recipients.filter((r) => r.trackingIncluded === true)
          .length,
        trackingExcluded: recipients.filter((r) => r.trackingIncluded === false)
          .length,
        trackingUnknown: recipients.filter((r) => r.trackingIncluded === null)
          .length,
        delivered: recipients.filter((r) => r.delivered).length,
        opened: recipients.filter((r) => r.imageRequests > 0).length,
        failed: recipients.filter((r) => r.bounced || r.dropped).length,
        unsubscribed: recipients.filter((r) => r.unsubscribed).length,
        uncertain: recipients.filter((r) => r.state !== "submitted").length,
        clicked: recipients.filter(
          (r) => r.homepageClicks + r.landingClicks + r.registerClicks > 0,
        ).length,
        registered: recipients.filter((r) => r.registered).length,
        verified: recipients.filter((r) => r.verified).length,
      },
      recipients,
    };
  }
  report(authorization: string | undefined, id: string) {
    this.owner(authorization);
    return this.reportData(this.campaign(id));
  }
  private findToken(token: string) {
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new NotFoundException();
    for (const c of this.store.mailingCampaigns.values()) {
      if (c.trackingTest?.delivery.token === token)
        return { c, d: c.trackingTest.delivery, lead: c.trackingTest.lead };
      for (const [leadId, d] of Object.entries(c.deliveries))
        if (d.token === token) {
          const lead = this.store.mailingLeads.get(leadId);
          if (lead) return { c, d, lead };
        }
    }
    throw new NotFoundException();
  }
  private event(token: string, event: MailingEvent) {
    const found = this.findToken(token);
    if (
      deliveryTracks(found.lead, found.d) &&
      !this.suppressed(found.lead) &&
      withinMeasurementWindow(found.d)
    ) {
      found.d.events = found.d.events
        .filter((e) => Date.parse(e.at) > Date.now() - 180 * 86400000)
        .slice(-499);
      if (
        !found.d.events.some(
          (e) =>
            e.kind === event.kind &&
            e.link === event.link &&
            e.automated === event.automated &&
            Date.parse(e.at) > Date.now() - 3000,
        )
      )
        found.d.events.push(event);
    }
    return found;
  }
  click(token: string, link: string, automated: boolean) {
    if (!["homepage", "landing", "register"].includes(link))
      throw new NotFoundException();
    const found = this.event(token, {
      kind: "click",
      at: new Date().toISOString(),
      link: link as "homepage",
      automated,
    });
    const target = new URL(this.targets(found.c)[link as "homepage"]);
    if (
      deliveryTracks(found.lead, found.d) &&
      !this.suppressed(found.lead) &&
      !automated &&
      withinMeasurementWindow(found.d)
    )
      target.searchParams.set("ml", token);
    return target.toString();
  }
  image(token: string, automated: boolean) {
    try {
      this.event(token, {
        kind: "image",
        at: new Date().toISOString(),
        automated,
      });
    } catch {}
  }
  view(token: string, path: string, automated: boolean) {
    const found = this.findToken(token),
      targets = this.targets(found.c);
    const valid = Object.entries(targets).find(
      ([, target]) => new URL(target).pathname === path,
    );
    if (!valid) return { recorded: false };
    this.event(token, {
      kind: "view",
      at: new Date().toISOString(),
      link: valid[0] as "homepage",
      automated,
    });
    return { recorded: true };
  }
  unsubscribe(token: string) {
    const { lead } = this.findToken(token);
    if (lead.id === "__tracking_test") return { unsubscribed: true };
    this.store.mailingSuppressions.set(tokenHash(lead.email), {
      at: new Date().toISOString(),
      reason: "recipient_unsubscribed",
    });
    lead.marketing = undefined;
    lead.tracking = undefined;
    return { unsubscribed: true };
  }
  webhook(
    raw: Buffer | undefined,
    signature: string | undefined,
    timestamp: string | undefined,
  ) {
    const publicKey = process.env.SENDGRID_EVENT_PUBLIC_KEY;
    if (
      !publicKey ||
      !raw ||
      !signature ||
      !timestamp ||
      !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
    )
      throw new ForbiddenException("Webhook nicht verifiziert.");
    let valid = false;
    try {
      valid = verify(
        "sha256",
        Buffer.concat([Buffer.from(timestamp), raw]),
        createPublicKey({
          key: Buffer.from(publicKey, "base64"),
          format: "der",
          type: "spki",
        }),
        Buffer.from(signature, "base64"),
      );
    } catch {}
    if (!valid) throw new ForbiddenException("Ungültige Webhook-Signatur.");
    let events: unknown;
    try {
      events = JSON.parse(raw.toString("utf8"));
    } catch {
      throw new BadRequestException("Ungültiges Ereignisformat.");
    }
    if (!Array.isArray(events) || events.length > 1000)
      throw new BadRequestException();
    for (const e of events) {
      if (!e || typeof e !== "object") continue;
      const c = this.store.mailingCampaigns.get(
          String(e.mailingCampaignId || ""),
        ),
        d = e.mailingLeadId === "__tracking_test"
          ? (c?.trackingTest && c.trackingTest.delivery.token === e.mailingTestToken ? c.trackingTest.delivery : undefined)
          : c?.deliveries[String(e.mailingLeadId || "")];
      if (
        !d ||
        !["delivered", "bounce", "dropped", "spamreport", "deferred"].includes(
          e.event,
        ) ||
        !Number.isFinite(e.timestamp) ||
        e.timestamp < 0 ||
        e.timestamp < Date.now() / 1000 - 180 * 86400 ||
        e.timestamp > Date.now() / 1000 + 300 ||
        typeof e.sg_event_id !== "string" ||
        d.events.some((x) => x.providerId === e.sg_event_id)
      )
        continue;
      d.events.push({
        kind: e.event,
        at: new Date(e.timestamp * 1000).toISOString(),
        providerId: e.sg_event_id,
      });
      if (d.events.length > 1000) d.events = d.events.slice(-1000);
      if (["bounce", "dropped", "spamreport"].includes(e.event)) {
        const lead = this.store.mailingLeads.get(String(e.mailingLeadId));
        if (lead)
          this.store.mailingSuppressions.set(tokenHash(lead.email), {
            at: new Date().toISOString(),
            reason: e.event,
          });
      }
    }
    return { accepted: true };
  }
}
