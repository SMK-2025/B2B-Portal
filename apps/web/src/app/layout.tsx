import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./styles.css";
import "./operator-notifications.css";
import "./public-brand.css";
import "./public-card-system.css";
import { NetworkTextProvider } from "./components/network-text-editor";
import { PwaRegister } from "./pwa-register";
import { CookieConsent } from "./components/cookie-consent";
import {MarketingAnalytics} from "./components/marketing-analytics";
import { AccessibilityRuntime } from "./components/accessibility-runtime";
import { PublicCardArtwork } from "./components/public-card-artwork";
import { shareImage } from "./components/public-metadata";
import { PublicNavigation } from "./components/public-navigation";
import { MailingAttributionBridge } from "./components/mailing-attribution-bridge";
import {CampaignAttributionBridge} from './components/campaign-attribution-bridge';
import {UsageTrackingBridge} from './components/usage-tracking-bridge';
import {LinkedInAttributionBridge} from './components/linkedin-attribution-bridge';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://unternehmer-netzwerke.de";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  verification: { google: ["naLaUy_bM5uxOf3-LxZtgZLbVyaEmxqK5edo_oSPNks", "FnX_f8Vs7lqHy1_L7GxCkbQPSY6IJxNUGQQ4dkNbDbc"] },
  title: {
    default: "Partnerportal für Netzwerke – unternehmer-netzwerke.de",
    template: "%s | unternehmer-netzwerke.de",
  },
  description:
    "Das geschlossene White-Label Partnerportal für Wirtschaftsnetzwerke, Verbände, Sportvereine, Verbundgruppen, Standortinitiativen und Partnerprogramme.",
  keywords: [
    "Partnerportal",
    "Netzwerk Plattform",
    "Mitgliederportal",
    "Unternehmensnetzwerk Software",
    "Verbandssoftware",
    "Sponsoren Netzwerk",
    "Franchise Portal",
    "Wirtschaftsförderung Netzwerk",
    "Business Club Software",
    "Partnerprogramm Plattform",
    "White Label Community Plattform",
    "B2B Netzwerk digitalisieren",
  ],
  authors: [{ name: "unternehmer-netzwerke.de" }],
  creator: "unternehmer-netzwerke.de",
  publisher: "unternehmer-netzwerke.de",
  openGraph: {
    type: "website",
    locale: "de_DE",
    url: siteUrl,
    siteName: "unternehmer-netzwerke.de",
    title: "Partnerportal für Netzwerke",
    description:
      "Geschlossene, individuell gebrandete Partnerportale für bessere Kommunikation, kürzere Kennenlernphasen und mehr Zusammenarbeit.",
    images: [shareImage],
  },
  twitter: {
    card: "summary_large_image",
    title: "Partnerportal für Netzwerke",
    description:
      "Mitglieder verbinden, Kommunikation fördern und Kooperationen erleichtern.",
    images: ["/markenbild"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  category: "business",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icons/b2b-matching-symbol-brand.png", type: "image/png" }],
    shortcut: "/icons/b2b-matching-symbol-brand.png",
    apple: [{ url: "/icons/apple-touch-icon-180.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "unternehmer-netzwerke.de",
    statusBarStyle: "black-translucent",
  },
  applicationName: "unternehmer-netzwerke.de",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#536bdb",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="de">
      <body>
        <a className="skipLink" href="#main-content">
          Zum Hauptinhalt springen
        </a>
        <PwaRegister />
        <AccessibilityRuntime />
        <div id="main-content" tabIndex={-1}>
          <NetworkTextProvider>{children}</NetworkTextProvider>
        </div>
        <PublicCardArtwork />
        <PublicNavigation />
        <MailingAttributionBridge />
        <CampaignAttributionBridge />
        <UsageTrackingBridge />
        <LinkedInAttributionBridge />
        <CookieConsent />
        <MarketingAnalytics />
      </body>
    </html>
  );
}
