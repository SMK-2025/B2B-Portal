"use client";
import "../network-pulse.css";
import { useEffect, useState } from "react";
import { getPortalSession, portalRequest } from "../lib/portal-api";
import { useNetworkAccess } from "./network-shell";
export type ChatPulseState = {
  amountNet?: number;
  publishAmount?: boolean;
  revision: number;
  stage: string;
  publicText: string;
  approvals: string[];
  hiddenBy: string[];
  history: { stage: string; comment: string; at: string }[];
};
const labels: Record<string, string> = {
  connection: "Neu vernetzt",
  recommendation: "Empfehlung ausgesprochen",
  chat: "Im Gespräch",
  offer: "Angebot",
  negotiation: "Verhandlungen",
  accepted: "Kooperation vereinbart",
  declined: "Angebot abgelehnt",
};
type Entry = {
  id: string;
  stage: string;
  text: string;
  at: string;
  partners: {
    name: string;
    company: string;
    logoUrl: string | null;
    membershipId?: string;
  }[];
};
export function NetworkPulse() {
  const access = useNetworkAccess(),
    [days, setDays] = useState(30),
    [entries, setEntries] = useState<Entry[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    if (!access?.networkId) return;
    let active = true;
    setEntries([]);
    setError("");
    async function load() {
      try {
        const data = await portalRequest<Entry[]>(
          `/networks/${access!.networkId}/pulse?days=${days}`,
          { token: getPortalSession() || "" },
        );
        if (active) setEntries(data);
      } catch {
        if (active) setError("Der Netzwerk-Puls ist gerade nicht verfügbar.");
      }
    }
    void load();
    const refreshConnections = () => { void load(); };
    window.addEventListener('network-connections-updated', refreshConnections);
    const timer = setInterval(() => void load(), 30000);
    return () => {
      active = false;
      window.removeEventListener('network-connections-updated', refreshConnections);
      clearInterval(timer);
    };
  }, [access?.networkId, days]);
  return (
    <section className="networkPulse networkCard">
      <header className="pulseHeading dashboardTileHeading">
        <div>
          <h2>Netzwerk-Puls</h2>
          <p>
            Vernetzungen, Gespräche, Empfehlungen und Kooperationen in deinem Netzwerk.
          </p>
        </div>
        <label>
          Zeitraum
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {[30, 60, 90, 180].map((d) => (
              <option key={d} value={d}>
                {d} Tage
              </option>
            ))}
          </select>
        </label>
      </header>
      <div className="pulseTimeline">
        {error ? (
          <p role="status">{error}</p>
        ) : entries.length ? (
          entries.map((item) => (
            <article key={item.id} className="pulseEntry">
              <div className="pulseEntryMeta">
                <span className="pulseBadge">{labels[item.stage] || 'Netzwerk-Aktivität'}</span>
                <time dateTime={item.at}>
                  {new Date(item.at).toLocaleDateString("de-DE", {timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric'})}
                </time>
              </div>
              <div className="pulseMemberPair" aria-label="Beteiligte Mitglieder">
                {item.partners.map((p, i) => (
                  <div className="pulseMember" key={p.membershipId || i}>
                    <span className="pulseMemberLogo" aria-hidden="true">
                      {p.logoUrl ? <img src={p.logoUrl} alt="" loading="lazy"/> : <span>{(p.company || p.name || 'M').slice(0,1).toUpperCase()}</span>}
                    </span>
                    <span className="pulseMemberCopy">
                      <strong>{p.company || p.name}</strong>
                      {p.company && p.name && <span>{p.name}</span>}
                    </span>
                  </div>
                ))}
              </div>
              {item.text && <p className="pulseEntryText">{item.text}</p>}
            </article>
          ))
        ) : (
          <p>
            Noch keine freigegebenen Aktivitäten in diesem Zeitraum. Ein guter
            Kontakt beginnt mit einem Gespräch.
          </p>
        )}
      </div>
      <small>
        Nur Status und gemeinsam freigegebene Beschreibungen – keine
        Chat-Inhalte oder empfohlene Kontaktdaten.
      </small>
    </section>
  );
}

export function CooperationRevenue() {
  const access = useNetworkAccess(),
    [revenue, setRevenue] = useState<{
      amountNet: number;
      cooperations: number;
      recommendations?:number;
    } | null>(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!access?.networkId) return;
    let active = true;
    const load = () =>
      portalRequest<{ amountNet: number; cooperations: number }>(
        `/networks/${access.networkId}/pulse/revenue`,
        { token: getPortalSession() || "" },
      )
        .then((r) => {
          if (active) setRevenue(r);
        })
        .catch(() => {
          if (active) setRevenue(null);
        });
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [access?.networkId]);
  return (
    <div className="cooperationRevenue">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <span>Umsatz durch Kooperationen</span>
        <strong>
          {revenue
            ? revenue.amountNet.toLocaleString("de-DE", {
                style: "currency",
                currency: "EUR",
              })
            : "–"}
        </strong>
      </button>
      {expanded && (
        <p>
          {revenue
            ? `${revenue.cooperations} gemeinsam bestätigte Kooperationen und ${revenue.recommendations || 0} vom Empfänger gemeldete Empfehlungsgeschäfte · Netto-Umsatz. Nur ausdrücklich veröffentlichte Beträge in diesem Netzwerk.`
            : "Die veröffentlichten Umsätze werden geladen."}
        </p>
      )}
    </div>
  );
}
