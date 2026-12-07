import {describe,expect,it} from "vitest";
import {platformBrandText} from "./platform-brand";
import {personalizeMail} from "../mailings/mailing-template";
describe("presentation-only platform rebrand",()=>{
 it("changes saved campaign copy without changing links or addresses",()=>{
  const input="B2B Matching · B2B-Matching.de · https://b2b-matching.de/anmelden?token=abc · service@b2b-matching.de";
  const result=platformBrandText(input);
  expect(result).toBe("unternehmer-netzwerke.de · unternehmer-netzwerke.de · https://b2b-matching.de/anmelden?token=abc · service@b2b-matching.de");
  expect(personalizeMail("B2B Matching für {{company}}",{company:"Firma"})).toBe("unternehmer-netzwerke.de für Firma");
 });
 it("keeps the generic matching concept and network identities intact",()=>{
  expect(platformBrandText("Kernkompetenz: B2B-Matching. Bayer 04 Leverkusen")).toBe("Kernkompetenz: B2B-Matching. Bayer 04 Leverkusen");
 });
});
