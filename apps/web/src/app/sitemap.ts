import type { MetadataRoute } from "next";
import { activeCityNetworks } from "./lib/active-city-networks";
// City networks can be activated after deployment; never freeze the catalog at build time.
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://unternehmer-netzwerke.de";
  const fixed = [
    ["/vorteile", "monthly", .9], ["/fuer-wen", "monthly", .9], ["/fragen", "monthly", .8],
    ["/eigenes-portal", "monthly", .95],
    ["/Leverkusen", "monthly", .9],
    ["/Koeln", "monthly", .9],
    ["", "weekly", 1], ["/loesungen", "monthly", .95], ["/funktionen", "monthly", .9], ["/so-funktionierts", "monthly", .8], ["/sicherheit", "monthly", .8],
    ["/loesungen/wirtschaftsnetzwerke", "monthly", .9], ["/loesungen/verbaende", "monthly", .9], ["/loesungen/sport-und-sponsorennetzwerke", "monthly", .9],
    ["/loesungen/franchise-und-verbundgruppen", "monthly", .9], ["/loesungen/standort-und-wirtschaftsfoerderung", "monthly", .9],
    ["/loesungen/businessclubs-und-empfehlungsnetzwerke", "monthly", .9], ["/loesungen/partnerprogramme-und-oekosysteme", "monthly", .9],
    ["/impressum", "yearly", .3], ["/agb", "yearly", .3],
    ["/datenschutz/unternehmen", "yearly", .3], ["/cookies", "yearly", .3], ["/barrierefreiheit", "yearly", .3]
  ].map(([path, changeFrequency, priority]) => ({ url: `${base}${path}`, changeFrequency, priority })) as MetadataRoute.Sitemap;
  return [...fixed,{url:`${base}/netzwerke`,changeFrequency:"weekly",priority:.9},...(await activeCityNetworks()).filter(city=>!["koeln","leverkusen"].includes(city.key)).map(city=>({url:`${base}${city.route}`,changeFrequency:"monthly" as const,priority:.8}))];
}
