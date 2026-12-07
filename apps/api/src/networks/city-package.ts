import { BadRequestException } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { NetworkRecord } from "../core/domain";
import type { PortalStore } from "../core/portal.store";
import { cityNetwork } from "./city-networks";
import { contributionPolicy } from "./member-contribution";

export const CITY_PACKAGE_VERSION = "city-selection-fixed-990-14900-v2";
export type CityPackage = {
  version: string;
  selectedSlugs: string[];
  networkIds: string[];
  networkNames: string[];
  nationwide: boolean;
  minimumMonthlyNetCents: number;
};
export function availableCityNetworks(store: Pick<PortalStore,"networks">) {
  return [...store.networks.values()].filter(n=>n.status==="active" && cityNetwork(n.slug))
    .map(n=>({slug:n.slug,name:n.name,city:cityNetwork(n.slug)!.city}))
    .sort((a,b)=>a.city.localeCompare(b.city,"de"));
}
/** Server-authoritative scope and minimum. Never trusts a browser price or network ID. */
export function cityPackagePlan(store: Pick<PortalStore,"networks">, network: NetworkRecord, raw?: unknown) {
  if(raw===undefined) return {network, cityPackage:undefined};
  if(cityNetwork(network.slug) && !contributionPolicy(network) && Array.isArray(raw) && raw.length===1 && raw[0]===network.slug)
    return {network,cityPackage:undefined};
  if(!cityNetwork(network.slug) || !contributionPolicy(network))
    throw new BadRequestException("Zusätzliche Stadtnetzwerke sind nur im aktuellen Stadtnetzwerk-Beitragsmodell buchbar.");
  if(!Array.isArray(raw) || !raw.length || raw.length>100 || raw.some(s=>typeof s!=="string") || new Set(raw).size!==raw.length || !raw.includes(network.slug))
    throw new BadRequestException("Bitte eine eindeutige Stadtauswahl einschließlich Ihres gewählten Stadtnetzwerks übermitteln.");
  const active=[...store.networks.values()].filter(n=>n.status==="active" && cityNetwork(n.slug));
  const selected=raw.map(slug=>active.find(n=>n.slug===slug));
  if(selected.some(n=>!n)) throw new BadRequestException("Die Auswahl enthält ein nicht verfügbares Stadtnetzwerk. Vereins- und geschlossene Netzwerke sind ausgeschlossen.");
  const selectedSlugs=(raw as string[]).slice().sort();
  const nationwide=selectedSlugs.length>=10;
  const covered=(nationwide?active:selected as NetworkRecord[]).slice().sort((a,b)=>a.slug.localeCompare(b.slug));
  const minimumMonthlyNetCents=nationwide?14900:selectedSlugs.length*990;
  const policy=contributionPolicy(network)!;
  const version=CITY_PACKAGE_VERSION+":"+createHash("sha256").update(JSON.stringify([policy.version,selectedSlugs])).digest("hex").slice(0,24);
  const cityPackage:CityPackage={version,selectedSlugs,networkIds:covered.map(n=>n.id),networkNames:covered.map(n=>n.name),nationwide,minimumMonthlyNetCents};
  if(selectedSlugs.length===1) return {network,cityPackage};
  return {cityPackage,network:{...network,settings:{...network.settings,
    memberMonthlyNetCents:minimumMonthlyNetCents,
    memberContribution:{...policy,minimumMonthlyNetCents,version},
    // Limited free-start places belong to a single network, never a nationwide package.
    launchPromotion:network.settings.launchPromotion?{...network.settings.launchPromotion,enabled:false}:undefined,
  }}};
}
