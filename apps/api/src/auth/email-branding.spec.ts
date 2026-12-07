import { describe, expect, it } from "vitest";
import { EmailService } from "./email.service";
import type { PortalStore } from "../core/portal.store";
describe("email presentation", () => {
  it("preserves HTML escaping independently of the palette", () => {
    const service=new EmailService();
    expect((service as unknown as {escape:(v:string)=>string}).escape("O'Connor & <Test>")).toBe("O&#039;Connor &amp; &lt;Test&gt;");
  });
  it("uses the city palette without overwriting an independent club's colors", () => {
    for (const [slug,expected] of [["unternehmernetzwerkkoeln","#c64b00"],["bayer04leverkusen","#ff0000"]]) {
      const network={slug,name:"Netzwerk",primaryColor:"#ff0000",secondaryColor:"#111111",logoUrl:null};
      const store={networks:new Map([["n",network]]),networkBySlug:new Map([[slug,"n"]])} as unknown as PortalStore;
      const service=new EmailService(store);
      const html=(service as unknown as {template:(...args:string[])=>string}).template("Titel","Text","Anmelden",`https://portal.test.invalid/anmelden?network=${slug}`,"Hinweis");
      expect(html).toContain(`bgcolor="${expected}"`);
      expect(network.primaryColor).toBe("#ff0000");
    }
  });
  it("uses current platform colors and table-cell button padding without legacy green", () => {
    const service = new EmailService();
    const html = (
      service as unknown as { template: (...args: string[]) => string }
    ).template(
      "Titel",
      "Inhalt",
      "Zur Verwaltung",
      "https://portal.test.invalid/portal/admin",
      "Hinweis",
    );
    expect(html).toContain('bgcolor="#c64b00"');
    expect(html).toContain("mso-padding-alt:16px 28px");
    expect(html).toContain('font color="#ffffff"');
    expect(html).toContain('color:#ffffff !important;text-decoration:none;">Zur Verwaltung</span>');
    expect(html).not.toMatch(/#087f79|#078d84|#eef3f2|#16a098/i);
    expect(html).toContain("unternehmer-netzwerke-logo.png");
    expect(html).toContain("unternehmer-netzwerke.de");
    expect(html).toContain("https://portal.test.invalid/portal/admin");
  });
});
