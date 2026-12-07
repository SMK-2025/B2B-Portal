/** Presentation only: never rewrite a destination, sender address or persisted ID. */
export function platformBrandText(text: string): string {
  return text.replace(/https?:\/\/[^\s<>"']+|[\w.+-]+@[\w.-]+\.[a-z]+|Kernkompetenz: B2B-Matching\.|B2B[ -]Matching(?:\.de)?/gi, value =>
    /^https?:\/\/|@|^Kernkompetenz:/i.test(value) ? value : "unternehmer-netzwerke.de");
}
