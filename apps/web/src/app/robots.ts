import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://unternehmer-netzwerke.de";
  return { rules: { userAgent: "*", allow: "/", disallow: ["/portal/", "/registrieren", "/anmelden", "/api/", "/entwurf-", "/teilnahmestatus/", "/email-bestaetigen", "/passwort-", "/team-einladung"] }, sitemap: `${base}/sitemap.xml`, host: base };
}
