import Link from "next/link";
import { CookieSettingsButton } from "./cookie-consent";
import { HomeMotion } from "./home-motion";
import { targetAudiences } from "./public-site-data";

export function Logo() {
  return (
    <Link className="v2Logo" href="/" aria-label="unternehmer-netzwerke.de Startseite">
      <img src="/images/unternehmer-netzwerke-logo.png" alt="unternehmer-netzwerke.de" />
    </Link>
  );
}

export function SiteHeader() {
  return (
    <>
      <HomeMotion />
      <header className="v2Header">
        <Logo />
        <nav aria-label="Hauptnavigation">
          <details className="solutionsMenu">
            <summary>Lösungen</summary>
            <div>
              {targetAudiences.map((item) => (
                <Link key={item.href} href={item.href as never}>
                  <b>{item.label}</b>
                  <small>{item.short}</small>
                </Link>
              ))}
              <Link className="allSolutions" href={"/loesungen" as never}>
                Alle Zielgruppen ansehen →
              </Link>
            </div>
          </details>
          <Link href={"/funktionen" as never}>Funktionen</Link>
          <Link href={"/so-funktionierts" as never}>Einführung</Link>
          <Link href={"/sicherheit" as never}>Sicherheit</Link>
        </nav>
        <div className="desktopActions">
          <Link className="v2Button small publicLoginButton" href="/anmelden">
            Login
          </Link>
          <Link
            className="v2Button small publicOwnPortalButton"
            href={"/eigenes-portal" as never}
          >
            Eigenes Portal
          </Link>
        </div>
        <details className="mobileMenu">
          <summary aria-label="Menü öffnen">
            <span />
            <span />
            <span />
          </summary>
          <div>
            <Link href={"/loesungen" as never}>Lösungen für Netzwerke</Link>
            {targetAudiences.map((item) => (
              <Link key={item.href} href={item.href as never}>
                {item.label}
              </Link>
            ))}
            <Link href={"/funktionen" as never}>Funktionen</Link>
            <Link href={"/so-funktionierts" as never}>Einführung</Link>
            <Link href={"/sicherheit" as never}>Sicherheit</Link>
            <hr />
            <Link className="v2Button publicLoginButton" href="/anmelden">
              Login
            </Link>
            <Link
              className="v2Button publicOwnPortalButton"
              href={"/eigenes-portal" as never}
            >
              Eigenes Portal
            </Link>
          </div>
        </details>
      </header>
    </>
  );
}

export function SiteFooter({
  formal = false,
  showPitch = true,
}: { formal?: boolean; showPitch?: boolean } = {}) {
  return (
    <>
      {showPitch && (
        <aside className="networkPitch" aria-label="Eigenes Netzwerkportal">
          <div className="networkPitchInner">
            <div>
              <span>White-Label-Netzwerkportal</span>
              <h2>
                {formal
                  ? "Sie bringen Menschen zusammen. Warum nicht auch zwischen den Treffen?"
                  : "Du bringst Menschen zusammen. Warum nicht auch zwischen den Treffen?"}
              </h2>
              <p>
                {formal
                  ? "Geben Sie Ihrem Netzwerk ein eigenes Portal – mit Ihrem Namen, Ihrem Logo und Ihren Farben. Dort finden Mitglieder den richtigen Kontakt, teilen Angebote und verabreden sich zum nächsten Treffen. Sie gestalten das Netzwerk, wir betreiben die Technik."
                  : "Gib deinem Netzwerk ein eigenes Portal – mit eurem Namen, eurem Logo und euren Farben. Dort finden Mitglieder den richtigen Kontakt, teilen Angebote und verabreden sich zum nächsten Treffen. Ihr gestaltet das Netzwerk, wir betreiben die Technik."}
              </p>
            </div>
            <Link className="v2Button" href={"/eigenes-portal" as never}>
              Eigenes Portal entdecken <span aria-hidden="true">→</span>
            </Link>
          </div>
        </aside>
      )}
      <FooterLinks />
    </>
  );
}

function FooterLinks() {
  return (
    <footer className="v2Footer">
      <div className="v2FooterTop">
        <div>
          <Logo />
          <p>
            Das Partnerportal für Netzwerke, die aus Mitgliedern eine aktive
            Gemeinschaft und aus Kontakten echte Zusammenarbeit machen.
          </p>
        </div>
        <div>
          <b>Zielgruppen</b>
          {targetAudiences.slice(0, 4).map((item) => (
            <Link key={item.href} href={item.href as never}>
              {item.label}
            </Link>
          ))}
        </div>
        <div>
          <b>Weitere Lösungen</b>
          {targetAudiences.slice(4).map((item) => (
            <Link key={item.href} href={item.href as never}>
              {item.label}
            </Link>
          ))}
        </div>
        <div>
          <b>Partnerportal</b>
          <Link href={"/Leverkusen" as never}>B2B-Netzwerk Leverkusen</Link>
          <Link href={"/Koeln" as never}>B2B-Netzwerk Köln</Link>
          <Link href={"/funktionen" as never}>Funktionen</Link>
          <Link href={"/so-funktionierts" as never}>Einführung</Link>
          <Link href={"/sicherheit" as never}>Sicherheit</Link>
          <Link href="/barrierefreiheit">Barrierefreiheit</Link>
        </div>
        <div>
          <b>Zugang</b>
          <Link href="/anmelden">Anmelden</Link>
          <Link href={"/eigenes-portal" as never}>Eigenes Portal</Link>
        </div>
        <div>
          <b>Rechtliches</b>
          <Link href="/impressum">Impressum</Link>
          <Link href="/agb">AGB</Link>
          <Link href="/datenschutz/unternehmen">Datenschutz</Link>
          <Link href="/cookies">Cookies</Link>
          <CookieSettingsButton />
        </div>
      </div>
      <div className="v2FooterBottom">
        <span>© 2026 unternehmer-netzwerke.de</span>
        <span>Das Netzwerk für Netzwerke.</span>
      </div>
    </footer>
  );
}

export function PageHero({
  eyebrow,
  title,
  lead,
  action,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  action: string;
  secondary?: string;
}) {
  return (
    <section className="subHero">
      <div>
        <span>{eyebrow}</span>
        <h1>{title}</h1>
        <p>{lead}</p>
        <div>
          <a
            className="v2Button"
            href="mailto:service@unternehmer-netzwerke.de?subject=Partnerportal%20anfragen"
          >
            {action} →
          </a>
        </div>
      </div>
    </section>
  );
}

export function CTA({
  title,
  text,
}: {
  title: string;
  text: string;
  role: string;
}) {
  return (
    <section className="v2Cta">
      <span>PARTNERPORTAL ANFRAGEN</span>
      <h2>{title}</h2>
      <p>{text}</p>
      <a
        className="v2Button light"
        href="mailto:service@unternehmer-netzwerke.de?subject=Partnerportal%20anfragen"
      >
        Unverbindlich anfragen →
      </a>
    </section>
  );
}
