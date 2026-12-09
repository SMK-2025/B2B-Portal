"use client";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { getPortalSession, portalRequest } from "../lib/portal-api";
import "./admin-member-profile.css";

type Profile = Record<string, unknown> & { updatedAt?: string; status?: string; logoUrl?: string | null; heroImageUrl?: string | null; contactPhotoUrl?: string | null; sections?: Array<{ title: string; body: string; area?: string }> };
type Data = { organization: { displayName: string; websiteUrl: string | null }; profile: Profile | null };
const groups = [
  { title: "Unternehmen", fields: [["companyName", "Unternehmensname"], ["tagline", "Kurzversprechen"], ["description", "Unternehmensbeschreibung", "long"], ["websiteUrl", "Homepage", "url"], ["services", "Leistungen", "long"], ["industries", "Branchen"]] },
  { title: "Kontakt und Adresse", fields: [["contactName", "Ansprechpartner"], ["contactPosition", "Position"], ["contactEmail", "E-Mail-Adresse", "email"], ["contactPhone", "Telefon"], ["street", "Straße und Hausnummer"], ["postalCode", "Postleitzahl"], ["city", "Ort"], ["country", "Land"]] },
  { title: "Weitere Inhalte", fields: [["personalMessage", "Persönliche Mitteilung", "long"], ["offers", "Angebote", "long"], ["lookingFor", "Das suche ich", "long"], ["meetingUrl", "Terminlink", "url"]] },
];

export function AdminMemberProfile({ networkId, userId, onClose }: { networkId: string; userId: string; onClose: () => void }) {
  const [data, setData] = useState<Data | null>(null), [value, setValue] = useState<Profile>({}), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [reading, setReading] = useState(false);
  const path = `/networks/admin/${networkId}/members/${userId}/profile`;
  useEffect(() => {
    let active = true;
    portalRequest<Data>(path, { token: getPortalSession() || "" }).then(result => {
      if (!active) return;
      setData(result); setValue({ companyName: result.organization.displayName, websiteUrl: result.organization.websiteUrl, ...result.profile });
    }).catch(e => { if (active) setNotice(e instanceof Error ? e.message : "Seite konnte nicht geladen werden."); });
    return () => { active = false; };
  }, [path]);
  async function chooseImage(event: ChangeEvent<HTMLInputElement>, field: string) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 1_500_000) { setNotice("Bitte JPG, PNG oder WebP mit höchstens 1,5 MB wählen."); return; }
    setReading(true);
    try {
      const image = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); });
      setValue(current => ({ ...current, [field]: image })); setNotice("");
    } catch { setNotice("Bild konnte nicht geladen werden."); } finally { setReading(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!data || busy || reading) return;
    setBusy(true); setNotice("");
    try {
      const profile = await portalRequest<Profile>(path, { token: getPortalSession() || "", body: { ...value, expectedUpdatedAt: data.profile?.updatedAt || null } });
      setValue(profile); setData(current => current ? { ...current, profile } : current);
      setNotice("Änderungen gespeichert. Veröffentlichungsstatus und Zugang bleiben unverändert.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "Speichern fehlgeschlagen."); } finally { setBusy(false); }
  }
  const change = (field: string, text: string) => setValue(current => ({ ...current, [field]: text }));
  return <section className="networkCard adminMemberProfile" aria-label="Unternehmensseite bearbeiten">
    <header><h2>Unternehmensseite bearbeiten{data ? `: ${data.organization.displayName}` : ""}</h2><button type="button" className="portalSecondary" onClick={onClose}>Editor schließen</button></header>
    <p>Bearbeitung als Plattformbetreiber. Der Veröffentlichungsstatus bleibt unverändert. Es werden keine Zugangsdaten geändert und keine E-Mails versendet.</p>
    {notice && <p role="status">{notice}</p>}
    {!data && !notice && <p role="status">Unternehmensseite wird geladen …</p>}
    {data && <form onSubmit={save}>
      <p>Status: <strong>{data.profile?.status === "published" ? "Veröffentlicht" : "Entwurf · nicht veröffentlicht"}</strong></p>
      <fieldset disabled={busy || reading}><legend>Bilder</legend>
        {[["logoUrl", "Unternehmenslogo"], ["contactPhotoUrl", "Persönliches Foto"], ["heroImageUrl", "Herobild"]].map(([field, label]) => <div key={field} style={{ marginBottom: 16 }}>
          <label>{label}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => void chooseImage(event, field)} /></label>
          {typeof value[field] === "string" && value[field] && <><img src={String(value[field])} alt={label} style={{ display: "block", maxWidth: 200, maxHeight: 100, objectFit: "contain", margin: "8px 0" }} /><button type="button" onClick={() => setValue(current => ({ ...current, [field]: null }))}>{label} entfernen</button></>}
        </div>)}
      </fieldset>
      {groups.map(group => <details key={group.title} open={group.title === "Unternehmen"}><summary>{group.title}</summary><fieldset disabled={busy || reading} style={{ display: "grid", gap: 12 }}>
        {group.fields.map(([field, label, type]) => <label key={field}>{label}{type === "long" ? <textarea rows={4} value={String(value[field] || "")} onChange={event => change(field, event.target.value)} /> : <input type={type || "text"} value={String(value[field] || "")} onChange={event => change(field, event.target.value)} />}</label>)}
      </fieldset></details>)}
      {!!value.sections?.length && <details><summary>Zusätzliche Textabschnitte</summary>{value.sections.map((section, index) => <fieldset key={index} disabled={busy || reading}><label>Überschrift<input value={section.title} onChange={event => setValue(current => ({ ...current, sections: current.sections?.map((s, i) => i === index ? { ...s, title: event.target.value } : s) }))} /></label><label>Text<textarea rows={4} value={section.body} onChange={event => setValue(current => ({ ...current, sections: current.sections?.map((s, i) => i === index ? { ...s, body: event.target.value } : s) }))} /></label></fieldset>)}</details>}
      <button type="submit" className="portalPrimary" disabled={busy || reading}>{busy ? "Wird gespeichert …" : reading ? "Bild wird geladen …" : "Änderungen speichern"}</button>
    </form>}
  </section>;
}
