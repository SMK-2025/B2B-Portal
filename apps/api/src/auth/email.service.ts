import {
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { OPERATOR_EMAIL } from "../core/operator-mail";
import { PortalStore } from "../core/portal.store";

@Injectable()
export class EmailService {
  constructor(@Optional() private readonly store?: PortalStore) {}
  private readonly logger = new Logger(EmailService.name);
  async sendCreditNote(to:string,number:string,pdf:Uint8Array){
    if(!process.env.SENDGRID_API_KEY||!process.env.MAIL_FROM_EMAIL)throw new ServiceUnavailableException("Korrekturbeleg-Versand ist nicht konfiguriert.");
    const text=`Guten Tag,\n\nim Anhang erhalten Sie die Rechnungskorrektur ${number} für den nicht mehr genutzten Zeitraum Ihrer bisherigen Stadtnetzwerk-Buchung. Der Bezug zur ursprünglichen Rechnung und der angerechnete Betrag stehen im Beleg. Das Guthaben wird mit den neuen Monatsrechnungen verrechnet. Bitte nicht zusätzlich überweisen.\n\nMedia Online Innovations Group, Inhaber Martin Kelm\nmail@media-online-innovations.group`;
    await this.send({to,bcc:OPERATOR_EMAIL,subject:`unternehmer-netzwerke.de · Rechnungskorrektur ${number}`,text,html:`<p>${this.escape(text).replace(/\n/g,"<br>")}</p>`,attachments:[{content:Buffer.from(pdf).toString("base64"),filename:number+".pdf",type:"application/pdf",disposition:"attachment"}]});
  }
  async sendPrepaidInvoice(to:string,number:string,dueOn:string,pdf:Uint8Array,dueGrossCents:number){
    if(!process.env.SENDGRID_API_KEY||!process.env.MAIL_FROM_EMAIL)throw new ServiceUnavailableException("Rechnungsversand ist nicht konfiguriert.");
    const text=`Guten Tag,\n\nim Anhang erhalten Sie Ihre Monatsrechnung ${number}. Bereits angerechnetes Guthaben ist im Beleg ausgewiesen. ${dueGrossCents===0?"Diese Rechnung ist vollständig durch Guthaben gedeckt. Es erfolgt kein Einzug.":`Nur der offene Betrag von ${(dueGrossCents/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"})} wird frühestens am ${new Date(dueOn+"T12:00:00Z").toLocaleDateString("de-DE")} über Ihr SEPA-Mandat eingezogen. Die tatsächliche Kontobelastung hängt von der Bankbearbeitung ab.`} Bitte nicht zusätzlich überweisen.\n\nMedia Online Innovations Group, Inhaber Martin Kelm\nmail@media-online-innovations.group`;
    await this.send({to,bcc:OPERATOR_EMAIL,subject:`unternehmer-netzwerke.de · Monatsrechnung ${number}`,text,html:`<p>${this.escape(text).replace(/\n/g,"<br>")}</p>`,attachments:[{content:Buffer.from(pdf).toString("base64"),filename:number+".pdf",type:"application/pdf",disposition:"attachment"}]});
  }
  async sendSepaInvoiceStatus(input:{to:string;number:string;paid:boolean;grossCents:number;url:string}) {
    if(!process.env.SENDGRID_API_KEY || !process.env.MAIL_FROM_EMAIL)
      throw new ServiceUnavailableException("SEPA-Rechnungsversand ist nicht konfiguriert.");
    const url=new URL(input.url);
    if(url.protocol!=="https:" || url.hostname!=="invoice.stripe.com" || url.username || url.password)
      throw new ServiceUnavailableException("Ungültiger Rechnungslink.");
    const amount=(input.grossCents/100).toLocaleString("de-DE",{style:"currency",currency:"EUR"});
    const subject=`unternehmer-netzwerke.de · ${input.paid?"Monatsrechnung":"Lastschrift nicht erfolgreich"} ${input.number}`;
    const text=`Guten Tag,\n\n${input.paid?`Ihre monatliche SEPA-Zahlung über ${amount} wurde bestätigt. Ihre Monatsrechnung ${input.number} können Sie über den folgenden Link ansehen und als PDF herunterladen. Bitte überweisen Sie diesen Betrag nicht zusätzlich.`:`Ihre monatliche SEPA-Lastschrift über ${amount} war nicht erfolgreich. Die Rechnung ${input.number} ist noch offen. Bitte prüfen Sie Ihre Abrechnung im Portal oder wenden Sie sich an uns. Es wurde keine erfolgreiche Zahlung bestätigt.`}\n\n${url.href}\n\nDiese Nachricht betrifft ausschließlich Ihre Mitgliedschaft bei unternehmer-netzwerke.de.\n\nMedia Online Innovations Group, Inhaber Martin Kelm\nmail@media-online-innovations.group`;
    await this.send({to:input.to,bcc:OPERATOR_EMAIL,subject,text,html:`<p>${this.escape(text).replace(/\n/g,"<br>")}</p>`});
  }
  async sendInvoice(
    to: string,
    number: string,
    dueOn: string,
    pdf: Uint8Array,
    paymentMethod?:"sepa",
  ) {
    if (!process.env.SENDGRID_API_KEY || !process.env.MAIL_FROM_EMAIL)
      throw new ServiceUnavailableException(
        "Rechnungsversand ist nicht konfiguriert.",
      );
    const subject = `unternehmer-netzwerke.de - Rechnung ${number}`;
    const text = `Guten Tag,\n\nim Anhang erhalten Sie Ihre Rechnung ${number} für Ihre gebuchte Portalnutzung bei unternehmer-netzwerke.de. ${paymentMethod==="sepa"?`Der Rechnungsbetrag wird ab dem ${new Date(dueOn + "T12:00:00Z").toLocaleDateString("de-DE")} über Ihr SEPA-Mandat eingezogen. Die tatsächliche Kontobelastung hängt von der Bankbearbeitung ab. Bitte überweisen Sie den Betrag nicht zusätzlich. Mandatsreferenz, Gläubiger-ID und Leistungszeitraum stehen auf der Rechnung.`:`Bitte überweisen Sie den Rechnungsbetrag bis zum ${new Date(dueOn + "T12:00:00Z").toLocaleDateString("de-DE")}. Die Bankverbindung und der Leistungszeitraum stehen auf der Rechnung.`}\n\nMedia Online Innovations Group, Inhaber Martin Kelm\nIm Weidenblech 25, 51371 Leverkusen\nmail@media-online-innovations.group`;
    await this.send({
      to,
      bcc: OPERATOR_EMAIL,
      subject,
      text,
      html: `<p>${this.escape(text).replace(/\n/g, "<br>")}</p>`,
      attachments: [
        {
          content: Buffer.from(pdf).toString("base64"),
          filename: `${number}.pdf`,
          type: "application/pdf",
          disposition: "attachment",
        },
      ],
    });
  }
  async sendNetworkNote(
    to: string,
    network: string,
    subject: string,
    body: string,
    cta: string,
    path: string,
  ) {
    const link = this.webUrl() + path;
    await this.send({
      to,
      subject: subject + " · " + network,
      text: body + "\n\n" + link,
      html: this.template(
        this.escape(subject),
        this.escape(body),
        this.escape(cta),
        link,
        "unternehmer-netzwerke.de · Ihr Mitgliederportal",
      ),
    });
  }
  async sendOperatorInformation(subject: string, text: string) {
    if (!process.env.SENDGRID_API_KEY || !process.env.MAIL_FROM_EMAIL)
      throw new ServiceUnavailableException(
        "Betreiber-Mailversand nicht konfiguriert.",
      );
    const link = this.webUrl() + "/portal/admin/anmeldungen";
    await this.send({
      to: OPERATOR_EMAIL,
      subject,
      text: text + "\n\nVerwaltung: " + link,
      html: this.template(
        subject,
        this.escape(text).replace(/\n/g, "<br>"),
        "Zur Verwaltung",
        link,
        "Betreiberinformation. Dies ist keine Rechnung.",
      ),
    });
  }

  directLinksEnabled(): boolean {
    return process.env.NODE_ENV !== "production";
  }
  async sendEmailChange(input: {
    email: string;
    firstName: string;
    token: string;
    networkSlug?: string;
  }): Promise<void> {
    const link =
      this.webUrl() +
      "/konto-email-bestaetigen?token=" +
      encodeURIComponent(input.token) +
      (input.networkSlug
        ? "&network=" + encodeURIComponent(input.networkSlug)
        : "");
    await this.send({
      to: input.email,
      subject: "Neue Login-E-Mail-Adresse bestätigen",
      text:
        "Hallo " +
        input.firstName +
        ",\n\nbestätigen Sie Ihre neue Login-E-Mail-Adresse:\n" +
        link +
        "\n\nDer Link gilt 30 Minuten. Zusätzlich wird Ihr aktuelles Passwort benötigt. Ohne Bestätigung bleibt Ihre bisherige Adresse gültig.",
      html: this.template(
        "Neue Login-E-Mail bestätigen",
        "Bitte bestätigen Sie die Änderung Ihrer Login-Adresse. Ihre bisherige Adresse bleibt bis dahin gültig.",
        "Neue Adresse bestätigen",
        link,
        "30 Minuten gültig. Zur Bestätigung benötigen Sie auch Ihr aktuelles Passwort.",
      ),
    });
  }
  async sendAccountSecurityNotice(
    email: string,
    message: string,
  ): Promise<void> {
    await this.send({
      to: email,
      subject: "Sicherheitshinweis zu Ihrem Partnerportal-Konto",
      text:
        message +
        "\n\nFalls Sie diese Änderung nicht veranlasst haben, wenden Sie sich umgehend an service@unternehmer-netzwerke.de.",
      html: this.template(
        "Sicherheitshinweis zu Ihrem Konto",
        this.escape(message),
        "Zum Partnerportal",
        this.webUrl() + "/anmelden",
        "Falls Sie diese Änderung nicht veranlasst haben, wenden Sie sich umgehend an service@unternehmer-netzwerke.de.",
      ),
    });
  }

  async sendVerification(input: {
    email: string;
    firstName: string;
    token: string;
    networkSlug?: string;
    networkInviteToken?: string;
  }): Promise<void> {
    const networkQuery = input.networkSlug
      ? `&network=${encodeURIComponent(input.networkSlug)}`
      : "";
    const inviteQuery = input.networkInviteToken
      ? `&invite=${encodeURIComponent(input.networkInviteToken)}`
      : "";
    const link = `${this.webUrl()}/email-bestaetigen?token=${encodeURIComponent(input.token)}${networkQuery}${inviteQuery}`;
    await this.send({
      to: input.email,
      subject: "E-Mail-Adresse für Ihr Partnerportal bestätigen",
      text: `Hallo ${input.firstName},\n\nbestätigen Sie Ihre geschäftliche E-Mail-Adresse:\n${link}\n\nDer Link ist 24 Stunden gültig.`,
      html: this.template(
        "Ihr Partnerportal-Zugang",
        `Hallo ${this.escape(input.firstName)}, bestätigen Sie bitte Ihre geschäftliche E-Mail-Adresse, um Ihr Konto zu aktivieren.`,
        "E-Mail-Adresse bestätigen",
        link,
        "Dieser Link ist 24 Stunden gültig.",
      ),
    });
  }

  async sendPasswordReset(input: {
    email: string;
    firstName: string;
    token: string;
  }): Promise<void> {
    const link = `${this.webUrl()}/passwort-zuruecksetzen?token=${encodeURIComponent(input.token)}`;
    await this.send({
      to: input.email,
      subject: "Passwort für unternehmer-netzwerke.de zurücksetzen",
      text: `Hallo ${input.firstName},\n\nvergeben Sie über diesen Link ein neues Passwort:\n${link}\n\nDer Link ist 60 Minuten gültig.`,
      html: this.template(
        "Passwort zurücksetzen",
        `Hallo ${this.escape(input.firstName)}, über den folgenden Link können Sie ein neues Passwort vergeben.`,
        "Neues Passwort vergeben",
        link,
        "Dieser Link ist 60 Minuten gültig. Falls Sie die Anfrage nicht gestellt haben, können Sie diese E-Mail ignorieren.",
      ),
    });
  }

  async sendNetworkInvitation(input: {
    email: string;
    networkName: string;
    networkSlug: string;
    inviteToken: string;
  }): Promise<void> {
    const link = `${this.webUrl()}/registrieren?network=${encodeURIComponent(input.networkSlug)}&email=${encodeURIComponent(input.email)}&invite=${encodeURIComponent(input.inviteToken)}`;
    await this.send({
      to: input.email,
      subject: `Ihre Einladung zum Netzwerkpartner-Portal · ${input.networkName}`,
      text: `Sie wurden in das Netzwerkpartner-Portal der Media Online Innovations Group eingeladen. Ihr Netzwerk: ${input.networkName}. Lernen Sie Unternehmen kennen, entdecken Sie Leistungen und knüpfen Sie neue Kontakte. Anbieter und Betreiber ist die Media Online Innovations Group.\n\nRegistrierung starten:\n${link}`,
      html: this.template(
        "Ihre Netzwerkeinladung",
        `Sie wurden in das <strong>Netzwerkpartner-Portal der Media Online Innovations Group</strong> eingeladen. Ihr Netzwerk: ${this.escape(input.networkName)}.<br><br>Lernen Sie Unternehmen kennen, entdecken Sie Leistungen und knüpfen Sie neue Kontakte. Anbieter und Betreiber ist die Media Online Innovations Group.`,
        "Registrierung starten",
        link,
        "Die Aufnahme erfolgt nach Prüfung durch die Netzwerkverwaltung.",
      ),
    });
  }

  async sendNetworkAccessGranted(input: {
    email: string;
    networkName: string;
    networkSlug: string;
  }): Promise<void> {
    const link = `${this.webUrl()}/registrieren?network=${encodeURIComponent(input.networkSlug)}&mode=login`;
    await this.send({
      to: input.email,
      subject: `Ihr Zugang zum Netzwerk ${input.networkName}`,
      text: `Ihr bestehendes Konto bei unternehmer-netzwerke.de wurde für das Netzwerk ${input.networkName} im Netzwerkpartner-Portal der Media Online Innovations Group freigeschaltet.\n\nJetzt anmelden:\n${link}`,
      html: this.template(
        "Ihr Netzwerkzugang ist freigeschaltet",
        `Ihr bestehendes Konto bei unternehmer-netzwerke.de wurde für das Netzwerk <strong>${this.escape(input.networkName)}</strong> im Netzwerkpartner-Portal der Media Online Innovations Group freigeschaltet.`,
        "Zum Netzwerk anmelden",
        link,
        "Melden Sie sich mit Ihrer bestehenden E-Mail-Adresse und Ihrem vorhandenen Passwort an.",
      ),
    });
  }
  async sendServiceHandover(
    email: string,
    slug: string,
    name: string,
    token: string,
  ) {
    if (!process.env.SENDGRID_API_KEY || !process.env.MAIL_FROM_EMAIL)
      throw new ServiceUnavailableException(
        "E-Mail-Versand nicht eingerichtet.",
      );
    const link =
      this.webUrl() +
      "/zugang-uebernehmen?network=" +
      encodeURIComponent(slug) +
      "#token=" +
      encodeURIComponent(token);
    await this.send({
      to: email,
      subject: "Einrichtung erfolgreich abgeschlossen · " + name,
      text:
        "Deine Partnerseite ist vorbereitet. Erstelle dein Passwort und prüfe deine Seite im Netzwerk " +
        name +
        ". Der Link ist 48 Stunden gültig.\n\nPasswort erstellen: " +
        link,
      html: this.template(
        "Einrichtung erfolgreich abgeschlossen",
        "Deine Partnerseite im Netzwerk <strong>" +
          this.escape(name) +
          "</strong> ist für dich vorbereitet. Nach der Passwortvergabe kannst du sie prüfen und selbst veröffentlichen.",
        "Passwort erstellen",
        link,
        "Dieser persönliche Link ist 48 Stunden gültig und nur einmal verwendbar.",
      ),
    });
  }

  async sendTeamInvitation(input: {
    email: string;
    organizationName: string;
    inviterName: string;
    token: string;
  }): Promise<void> {
    const link = `${this.webUrl()}/team-einladung?token=${encodeURIComponent(input.token)}`;
    await this.send({
      to: input.email,
      subject: `Einladung zum Unternehmenskonto ${input.organizationName}`,
      text: `${input.inviterName} hat Sie zum Unternehmenskonto ${input.organizationName} bei unternehmer-netzwerke.de eingeladen.\n\nEinladung annehmen:\n${link}\n\nDer Link ist 14 Tage gültig.`,
      html: this.template(
        "Ihre Teameinladung",
        `${this.escape(input.inviterName)} hat Sie eingeladen, im Unternehmenskonto <strong>${this.escape(input.organizationName)}</strong> mitzuarbeiten.`,
        "Einladung annehmen",
        link,
        "Dieser persönliche Link ist 14 Tage gültig und kann nur mit der eingeladenen E-Mail-Adresse verwendet werden.",
      ),
    });
  }

  async sendNetworkOrderConfirmation(input: {
    email: string;
    contact: string;
    networkName: string;
    orderId: string;
    billingCycle: "annual";
    monthlyNetCents: number;
  }): Promise<void> {
    const link = `${this.webUrl()}/portal`;
    const cycle = "zwölf Monate im Voraus";
    const monthly = (input.monthlyNetCents / 100).toLocaleString("de-DE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const annual = ((input.monthlyNetCents * 12) / 100).toLocaleString(
      "de-DE",
      { minimumFractionDigits: 2, maximumFractionDigits: 2 },
    );
    await this.send({
      to: input.email,
      subject: `Bestätigung Ihrer Netzwerk-Modulbuchung ${input.orderId}`,
      text: `Hallo ${input.contact},\n\nIhre verbindliche persönliche Modulbuchung für ${input.networkName} ist aktiv.\nBestellnummer: ${input.orderId}\nMonatlicher Preis: ${monthly} EUR netto\nAbrechnung: ${annual} EUR netto für zwölf Monate im Voraus\nMindestlaufzeit: 12 Monate\nZahlungsziel: 14 Tage nach Rechnungsstellung\nEinrichtungsgebühr: keine\n\nDie Rechnung folgt gesondert. Bei ausbleibender Zahlung kann der Portalbetreiber den Zugang sperren.`,
      html: this.template(
        "Ihre Modulbuchung ist aktiv",
        `Hallo ${this.escape(input.contact)}, Ihre verbindliche persönliche Modulbuchung für <strong>${this.escape(input.networkName)}</strong> ist aktiv.<br><br><strong>Bestellnummer:</strong> ${this.escape(input.orderId)}<br><strong>Monatlicher Preis:</strong> ${this.escape(monthly)} € netto<br><strong>Jahresbetrag:</strong> ${this.escape(annual)} € netto<br><strong>Abrechnung:</strong> ${this.escape(cycle)}<br><strong>Mindestlaufzeit:</strong> 12 Monate<br><strong>Zahlungsziel:</strong> 14 Tage nach Rechnungsstellung<br><strong>Einrichtungsgebühr:</strong> keine`,
        "Zum Netzwerkportal",
        link,
        "Die Rechnung folgt gesondert. Bei ausbleibender Zahlung kann der Portalbetreiber den Zugang sperren.",
      ),
    });
  }

  async sendLoginCode(email: string, code: string, purpose: string) {
    if (!process.env.SENDGRID_API_KEY || !process.env.MAIL_FROM_EMAIL)
      throw new ServiceUnavailableException(
        "Der Codeversand ist gerade nicht verfügbar.",
      );
    const text = `Ihr Sicherheitscode für ${purpose}: ${code}. Er ist zehn Minuten gültig. Geben Sie diesen Code nicht weiter.`;
    await this.send({
      to: email,
      subject: "Ihr Sicherheitscode · Netzwerkpartner-Portal",
      text,
      html: "<p>" + text + "</p>",
    });
  }
  async sendCampaignMail(message: {
    to: string;
    subject: string;
    text: string;
    html: string;
    customArgs?: Record<string, string>;
    unsubscribe?: string;
  }) {
    if (!process.env.SENDGRID_API_KEY || !process.env.MAIL_FROM_EMAIL)
      throw new ServiceUnavailableException(
        "Mailversand ist noch nicht eingerichtet.",
      );
    await this.send(message);
  }
  private async send(message: {
    to: string;
    subject: string;
    text: string;
    html: string;
    attachments?: {
      content: string;
      filename: string;
      type: string;
      disposition: string;
    }[];
    bcc?: string;
    customArgs?: Record<string, string>;
    unsubscribe?: string;
  }): Promise<void> {
    const apiKey = process.env.SENDGRID_API_KEY;
    const fromEmail = process.env.MAIL_FROM_EMAIL;
    const fromName = (process.env.MAIL_FROM_NAME ?? "unternehmer-netzwerke.de").replace(/B2B[ -]Matching(?:\.de)?/gi, "unternehmer-netzwerke.de");
    if (!apiKey || !fromEmail) {
      if (this.directLinksEnabled()) {
        this.logger.warn(
          "Mailversand ist nicht konfiguriert; direkter Testlink bleibt aktiv.",
        );
        return;
      }
      throw new ServiceUnavailableException(
        "Der E-Mail-Versand ist momentan nicht verfügbar. Bitte versuchen Sie es später erneut.",
      );
    }
    const apiBaseUrl = (
      process.env.SENDGRID_API_BASE_URL ?? "https://api.sendgrid.com"
    ).replace(/\/$/, "");
    const response = await fetch(`${apiBaseUrl}/v3/mail/send`, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [
          {
            to: [{ email: message.to }],
            ...(message.customArgs ? { custom_args: message.customArgs } : {}),
            ...(message.bcc &&
            message.bcc.toLowerCase() !== message.to.toLowerCase()
              ? { bcc: [{ email: message.bcc }] }
              : {}),
          },
        ],
        from: { email: fromEmail, name: fromName },
        subject: message.subject,
        ...(message.unsubscribe
          ? {
              headers: {
                "List-Unsubscribe": `<${message.unsubscribe}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            }
          : {}),
        ...(message.attachments ? { attachments: message.attachments } : {}),
        content: [
          { type: "text/plain", value: message.text },
          { type: "text/html", value: message.html },
        ],
        tracking_settings: {
          click_tracking: { enable: false, enable_text: false },
          open_tracking: { enable: false },
        },
        ...(process.env.MAIL_REPLY_TO
          ? { reply_to: { email: process.env.MAIL_REPLY_TO } }
          : {}),
      }),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      this.logger.error(
        `E-Mail-Versand fehlgeschlagen (${response.status}): ${detail}`,
      );
      throw new ServiceUnavailableException(
        "Die E-Mail konnte momentan nicht versendet werden. Bitte versuchen Sie es später erneut.",
      );
    }
  }

  private webUrl(): string {
    const configured = (
      process.env.PUBLIC_WEB_URL ??
      process.env.WEB_ORIGIN ??
      process.env.WEB_ORIGINS?.split(",")[0]?.trim() ??
      ""
    ).replace(/\/$/, "");
    if (configured) return configured;
    if (process.env.NODE_ENV === "test") return "https://portal.test.invalid";
    if (process.env.NODE_ENV === "development") return "http://localhost:3000";
    throw new ServiceUnavailableException(
      "Die öffentliche Portaladresse ist nicht konfiguriert.",
    );
  }

  private template(
    title: string,
    intro: string,
    button: string,
    link: string,
    note: string,
  ): string {
    const webUrl = this.webUrl();
    const safeLink = this.escape(link);
    const safeTitle = this.escape(title);
    const url = new URL(link);
    const slug =
      url.searchParams.get("network") ||
      url.searchParams
        .get("redirect")
        ?.match(/\/portal\/netzwerk\/([^/]+)/)?.[1];
    const network =
      slug && this.store
        ? this.store.networks.get(this.store.networkBySlug.get(slug) || "")
        : undefined;
    const color = (value: string | undefined, fallback: string) =>
      value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
    const primary = color(network?.primaryColor, "#5158bf");
    const secondary = color(network?.secondaryColor, "#30284f");
    const logoUrl =
      network?.logoUrl && /^https:\/\//i.test(network.logoUrl)
        ? network.logoUrl
        : `${webUrl}/images/unternehmer-netzwerke-logo.png`;
    const brandName = this.escape(network?.name || "unternehmer-netzwerke.de");
    const html = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${safeTitle} | unternehmer-netzwerke.de</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f6fc;font-family:Arial,Helvetica,sans-serif;color:#30284f;-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${safeTitle} bei unternehmer-netzwerke.de</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background-color:#f5f6fc;">
    <tr>
      <td align="center" style="padding:38px 14px;">
        <table role="presentation" width="620" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:620px;">
          <tr>
            <td align="center" style="padding:0 24px 24px;">
              <a href="${this.escape(webUrl)}" style="text-decoration:none;">
                <img src="${this.escape(logoUrl)}" width="230" alt="${brandName}" style="display:block;width:230px;max-width:75%;height:auto;border:0;">
              </a>
            </td>
          </tr>
          <tr>
            <td style="background-color:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 16px 45px rgba(16,44,66,.12);">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td bgcolor="#30284f" style="padding:25px 34px;background-color:#30284f;background-image:linear-gradient(120deg,#30284f 0%,#5158bf 100%);">
                    <p style="margin:0 0 7px;color:#c7d9ff;font-size:11px;line-height:16px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;">unternehmer-netzwerke.de · Partnerportal für Netzwerke</p>
                    <h1 style="margin:0;color:#ffffff;font-family:Georgia,'Times New Roman',serif;font-size:29px;line-height:37px;font-weight:500;">${safeTitle}</h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding:34px 34px 30px;">
                    <p style="margin:0;color:#243e50;font-size:17px;line-height:28px;">${intro}</p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td height="28" style="height:28px;line-height:28px;font-size:1px;">&nbsp;</td></tr></table>
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td align="center" valign="middle" bgcolor="#5158bf" style="border-radius:9px;background-color:#5158bf;padding:16px 28px;mso-padding-alt:16px 28px;">
                          <a href="${safeLink}" style="display:inline-block;color:#ffffff !important;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;font-weight:700;text-align:center;mso-line-height-rule:exactly;"><font color="#ffffff"><span style="color:#ffffff !important;text-decoration:none;">${this.escape(button)}</span></font></a>
                        </td>
                      </tr>
                    </table>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td height="26" style="height:26px;line-height:26px;font-size:1px;">&nbsp;</td></tr></table>
                    <p style="margin:0 0 17px;color:#607786;font-size:14px;line-height:22px;">${this.escape(note)}</p>
                    <p style="margin:0;color:#718692;font-size:12px;line-height:19px;">Falls die Schaltfläche nicht funktioniert, kopieren Sie diesen Link in Ihren Browser:</p>
                    <p style="margin:6px 0 0;font-size:12px;line-height:19px;word-break:break-all;"><a href="${safeLink}" style="color:#5158bf;text-decoration:underline;">${safeLink}</a></p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:24px 22px 0;color:#6b808c;font-size:11px;line-height:18px;">
              <p style="margin:0 0 7px;">Diese Nachricht wurde automatisch durch unternehmer-netzwerke.de versendet.</p>
              <p style="margin:0;">Media Online Innovations Group · Inhaber Martin Kelm<br>Im Weidenblech 25 · 51371 Leverkusen</p>
              <p style="margin:9px 0 0;"><a href="${this.escape(webUrl)}/impressum" style="color:#5158bf;">Impressum</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="${this.escape(webUrl)}/datenschutz/unternehmen" style="color:#5158bf;">Datenschutz</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
    return html
      .replaceAll("#5158bf", primary)
      .replaceAll("#30284f", secondary)
      .replace(
        "unternehmer-netzwerke.de · Partnerportal für Netzwerke",
        `${brandName} · Partnerportal`,
      );
  }

  private escape(value: string): string {
    return value.replace(
      /[&<>"']/g,
      (character) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#039;",
        })[character]!,
    );
  }
}
