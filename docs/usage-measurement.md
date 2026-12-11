# Reichweite und Nutzung

## Messmodell

Eigenständige Einwilligung `usage=true`, Informationsversion `2026-12-11-usage-v1`. Alte Kampagnen- oder Statistikzustimmungen erlauben keine neue Portal-Nutzungsanalyse. Kein neuer externer Empfänger. GA4 misst öffentliche Interaktionen nur nach seiner separaten Statistik-Zustimmung; private Bereiche sind ausgeschlossen.

Eigene Tabellen `un_usage_sessions` / `un_usage_events`, außerhalb der PortalStore-Persistenz. Zufällige Kennung im Sitzungsspeicher, 30 Minuten Inaktivität / höchstens 24 Stunden Wiederverwendung. Hash auf dem Server. Aufbewahrung 30 Tage, stündliche Bereinigung; Widerruf löscht erreichbare Sitzung mit Ereignissen. Keine IPs, freien URLs, Suchbegriffe, Formulareingaben oder Inhalte von Chats / Empfehlungen / Videocalls. Neue Konten können intern zur Ergebnisableitung verknüpft werden; nur aggregierte Ausgabe, keine Kontodaten an GA4 oder LinkedIn. Plattformbetreiber wird bei authentifizierten Messanfragen ausgeschlossen.

## Ereignisse und Grenzen

- Alle 80 Stadtseiten, feste öffentliche Seitenkategorien, CTA-Klicks, externe Homepage-Klicks, Stadtsuche ohne Suchtexte, Scrollschwellen einmal je Seitenansicht.
- Aktive Zeit in 30-Sekunden-Intervallen bei Sichtbarkeit, Fokus und Aktivität; kein präziser Aufenthalts- oder Anwesenheitsnachweis.
- Registrierungsschritte, erfolgreich übermittelte Formulare und feste Validierungsfehler. Abbruch erst nach 30 Minuten ohne Ereignis; Gerätewechsel, Widerruf und mehrere Tabs bleiben Messgrenzen.
- Portalbereiche, Mitgliedersuche, erfolgreiche API-Aktionen: Nachrichten, Empfehlungen, Videoplanung, Meetingzugang, Veranstaltungen, Rückmeldungen, Profile und Beiträge. Kein Polling als Nutzungserfolg. Ein Meetingzugang ist keine Videoteilnahme, eine Rückmeldung keine tatsächliche Anwesenheit.
- Neue Konten, Buchungen, SEPA und positive bestätigte erste Zahlungen getrennt. Bestehende Konten und Erweiterungen zählen nicht als Neugewinnung. Keine Änderungen oder Stripe-Aufrufe durch Reporting.

## Noch externe Anbindungen erforderlich

Kein automatischer Import aus GA4, Search Console oder LinkedIn ohne geeignete freigegebene Berichtsverbindung. Zielgruppenmerkmale, Impressionen, Suchanfragen und tatsächliche Anzeigenkosten werden nicht erfunden. Die Oberfläche kennzeichnet diese Grenzen ausdrücklich. Es wird keine Kampagne angelegt oder aktiviert und kein Insight-Tag / keine CAPI heimlich eingebaut.

## Abnahme

Isolierte PostgreSQL-kompatible Tests für Einwilligung, Datenallowlist, Duplikate, Privatbereichsschutz, Widerruf und Abbruchlogik. Frontendtests für alle Städte, feste Kategorien und den Ausschluss privater Werte. Vor Livegang vollständige vorhandene Testreihen, Typechecks und Builds. Danach Betreiberansicht und consent-gesteuerte Messung ohne echten Kauf prüfen.
