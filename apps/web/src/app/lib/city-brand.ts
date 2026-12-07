import { cityNetwork } from "./city-networks";
export const CITY_BRAND = {
  primaryColor: "#c64b00",
  secondaryColor: "#171717",
  logoUrl: "/images/unternehmer-netzwerke-logo.png",
} as const;
export function ownCityBrand<
  T extends {
    slug: string;
    primaryColor: string;
    secondaryColor: string;
    logoUrl: string | null;
  },
>(brand: T): T {
  return cityNetwork(brand.slug) ? { ...brand, ...CITY_BRAND } : brand;
}
