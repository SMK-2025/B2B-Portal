"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getPortalSession, portalRequest } from "../lib/portal-api";
import { AdminNetworkUsers } from "./admin-network-users";

type Activity = {
  items: Array<{ id: string; title: string; createdAt: string; kind: string; unread: boolean;
    pending: boolean; area: string; networkId: string; networkName: string; networkSlug: string }>;
  unreadCount: number; pendingCount: number; asOf: string; paymentNotice?: string | null;
};

export function OperatorNotifications() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Activity | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [selectedNetwork, setSelectedNetwork] = useState<{id:string;name:string;key:number}|null>(null);
  const requestId = useRef(0);
  const marking = useRef(false);
  async function load() {
    if (marking.current) return;
    const token = getPortalSession();
    if (!token) return;
    const id = ++requestId.current;
    try {
      const result = await portalRequest<Activity>("/networks/operator/activity", { token });
      if (id === requestId.current) { setData(result); setError(""); }
    } catch { if (id === requestId.current) setError("Benachrichtigungen konnten nicht aktualisiert werden. Bitte erneut versuchen."); }
  }
  useEffect(() => {
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("operator-activity-updated", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      ++requestId.current; clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("operator-activity-updated", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  async function markAll() {
    if (!data || marking.current) return;
    marking.current = true; ++requestId.current; setBusy(true);
    try {
      const result = await portalRequest<Activity>("/networks/operator/activity/seen", {
        token: getPortalSession() || "", body: { asOf: data.asOf },
      });
      setData(result); setError("");
      window.dispatchEvent(new Event("operator-activity-updated"));
    } catch { setError("Der Lesestatus konnte nicht gespeichert werden. Bitte erneut versuchen."); }
    finally { marking.current = false; setBusy(false); }
  }
  const items = data?.items.filter(item => !onlyUnread || item.unread) || [];
  return <div className="operatorNotifications" onClick={event => event.stopPropagation()}>
    <button type="button" className="operatorNotificationBell" aria-haspopup="dialog"
      aria-label={`Betreiber-Benachrichtigungen${data ? `: ${data.unreadCount} ungelesen` : ""}${error ? ", Aktualisierung fehlgeschlagen" : ""}`}
      onClick={() => { dialog.current?.showModal(); void load(); }}>
      <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
      {!!data?.unreadCount && <span className="operatorNotificationCount">{data.unreadCount > 99 ? "99+" : data.unreadCount}</span>}
      {!!(error || data?.paymentNotice) && <span className="operatorNotificationWarning" aria-hidden="true">!</span>}
    </button>
    <dialog ref={dialog} className="operatorNotificationDialog" aria-label="Neuigkeiten für den Betreiber"
      onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}>
      <header><div><small>BETREIBERÜBERSICHT</small><h2>Neuigkeiten aus Ihren Netzwerken</h2></div>
        <button type="button" className="portalSecondary" aria-label="Benachrichtigungen schließen" onClick={() => dialog.current?.close()}>×</button></header>
      <div className="operatorNotificationTools">
        <p aria-live="polite">{data ? `${data.unreadCount} ungelesen · ${data.pendingCount} zur Prüfung` : "Benachrichtigungen werden geladen …"}</p>
        <div><button type="button" className="portalSecondary" onClick={() => void load()} disabled={busy}>Aktualisieren</button>
          <button type="button" className="portalPrimary" onClick={() => void markAll()} disabled={busy || !data?.unreadCount}>Alle als gelesen markieren</button></div>
        <label><input type="checkbox" checked={onlyUnread} onChange={event => setOnlyUnread(event.target.checked)} /> Nur ungelesene anzeigen</label>
      </div>
      {error && <p className="operatorNotificationError" role="alert">{error}</p>}
      {data?.paymentNotice && <p className="operatorNotificationError" role="status">{data.paymentNotice}</p>}
      <div className="operatorNotificationItems">
        {items.map(item => <article key={`${item.networkId}:${item.id}`} className={item.unread ? "unread" : ""}>
          <span className={`operatorNotificationType ${item.kind}`} aria-hidden="true">{item.kind === "payment" ? "€" : item.kind === "member" || item.kind === "registration" ? "+" : item.pending ? "!" : "≡"}</span>
          <div className="operatorNotificationBody"><small>{item.networkName}{item.unread ? " · Neu" : " · Gelesen"}</small>
            <h3>{item.title}</h3><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}</time>
            {item.pending && <p>Ihre Prüfung steht noch aus.</p>}
            {item.area === "users" ? <button type="button" className="portalSecondary" onClick={()=>setSelectedNetwork({id:item.networkId,name:item.networkName,key:Date.now()})}>Nutzerübersicht öffnen</button> :
              <Link href={`/portal/netzwerk/${encodeURIComponent(item.networkSlug)}/${item.area}${item.kind === "event" ? `?event=${encodeURIComponent(item.id.replace("content:", ""))}` : ""}` as never}>Beitrag im Netzwerk öffnen →</Link>}
          </div>
        </article>)}
        {data && !items.length && <p className="operatorNotificationEmpty">{onlyUnread ? "Keine ungelesenen Benachrichtigungen." : "Noch keine Neuigkeiten vorhanden."}</p>}
      </div>
      <footer>Neueste 200 Meldungen · Offene Prüfungen bleiben in der Nutzerübersicht bestehen. Private Chats werden nicht angezeigt.</footer>
      {selectedNetwork && <AdminNetworkUsers key={selectedNetwork.key} id={selectedNetwork.id} name={selectedNetwork.name} autoOpen />}
    </dialog>
  </div>;
}
