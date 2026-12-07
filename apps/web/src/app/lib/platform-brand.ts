/** Only platform-controlled display copy; URLs and email addresses stay unchanged. */
export function platformBrandText(text: string): string {
  return text.replace(/https?:\/\/[^\s<>"']+|[\w.+-]+@[\w.-]+\.[a-z]+|B2B[ -]Matching(?:\.de)?/gi, value =>
    /^https?:\/\/|@/i.test(value) ? value : "unternehmer-netzwerke.de");
}
