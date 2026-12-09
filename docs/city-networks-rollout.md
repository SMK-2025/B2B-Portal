# Stadtnetzwerke: Ausbau auf 50 Städte

## Erweiterung vom 09.12.2026 auf 80 Stadtnetzwerke

Der ursprüngliche Katalog bleibt in Reihenfolge, Schlüsseln und Regionen erhalten.
Die 30 zusätzlich beauftragten Orte stehen ab Solingen am Ende des Katalogs.
Oldenburg (Oldb) entspricht dem bestehenden Eintrag Oldenburg; keine Dublette.

Die vorhandene Betreiberaktion legt ausschließlich fehlende Netzwerke an:
erwartet 30 neue, 50 bestehende, insgesamt 80. Sie überspringt Bestandsdatensätze
und versendet keine E-Mails. Vor und nach Aktivierung sind bestehende Netzwerk-
und Buchungsdaten zu vergleichen. Bestehende Mitglieder werden nicht umgebucht.
Das bundesweite Paket umfasst gemäß bestehender Logik alle aktiven Stadtnetzwerke;
geschlossene und Vereinsnetzwerke bleiben ausgeschlossen. Die Ortsauswahl und
die Preise (9,90 EUR je Stadt bis neun Städte; ab zehn 149 EUR insgesamt) bleiben.

Jede neue Stadt erhält eine direkte Kurz-URL, eigenes echtes Stadtfoto mit
Bildquellen, Titel, Beschreibung, kanonischer URL, strukturierter Ortszuordnung
und netzwerkbezogenen Registrierungs- und Loginlinks. Neue Fotos haben kleine
WebP-Auslieferungsvarianten. Die Sitemap wird zur Laufzeit aus aktiven Netzwerken
gebildet, damit eine Aktivierung nach dem Deployment sichtbar wird.

### Automatische Prüfungen und Grenzen

Die bestehende CI prüft Typen, Tests und Produktionsbuild vor der Freigabe.
Zusätzlich läuft `Public portal health` zweimal stündlich als rein lesende
GitHub-Aktion: API-Bereitschaft, Ortskatalog, Sitemap, KI-Verzeichnis, Startseite,
Indexierungsschutz der Zugangsseiten und vier repräsentative Stadtseiten.
`node scripts/monitor-public-portal.mjs --full` prüft alle Stadtseiten.
Fehler erscheinen im Actions-Protokoll; E-Mail-Benachrichtigungen hängen von den
persönlichen GitHub-Benachrichtigungseinstellungen ab. Zeitpläne können sich verzögern.

Keine unkontrollierte automatische Code-Reparatur: Der Monitor hat keine
Schreibrechte, Zugangsdaten oder Zahlungsbefugnisse. Er verändert weder Mitglieder
noch Buchungen, Stripe, Rechnungen oder Rechtsfall-Check. Solche Fehler erfordern
gezielte Diagnose, Regressionstest und kontrollierte Veröffentlichung. Diese
Prüfungen ersetzen keinen vollständigen manuellen Funktions- oder Sicherheitstest.

Betreiberauftrag vom 18.11.2026: Die 50 größten Städte mit eigenen Netzwerken
versorgen, Kölns aktuelle Konditionen übernehmen, Bestandsnetzwerke nicht ändern.

## Grundlage und Zuordnung

Katalog: `apps/api/src/networks/city-networks.json`. Web und API lesen dieselbe
Datei. Auswahl anhand der Städte-Statistik (Bevölkerungsstand 31.12.2025):
https://www.staedtetag.de/ueber-uns/statistik-der-staedte
https://www.staedtetag.de/files/dst/docs/Wir-ueber-uns/Statistik-der-Staedte/2026/1-abc-311225.pdf

Köln und Leverkusen behalten ihre Kennungen und URLs. Weitere Standorte erhalten
`/{stadt}` (z. B. `/bremen`, `/muenchen`) und eine eigene Netzwerkkennung. Diese
Adressen rendern direkt mit HTTP 200 ohne Weiterleitung. Auch Großschreibung
wie `/Bonn` funktioniert ohne Adresswechsel; der SEO-Canonical bleibt eindeutig.
Frühere `/netzwerke/{stadt}`-Links rendern weiterhin direkt, mit Canonical zur
kurzen Stadtadresse. Registrierung und Login
verwenden immer genau diese Kennung. Die technische Anmeldung ist gemeinsam,
Mitgliedschaft und interne Daten bleiben netzwerkbezogen.

## Anlage

Nur Plattformadministratoren: POST `/api/networks/admin/city-networks/provision`,
auch über den Button in der Netzwerkverwaltung. Der Vorgang ist wiederholbar;
bestehende Kennungen werden übersprungen, niemals überschrieben. Keine E-Mails,
Rechnungen oder neuen Benutzer werden durch den Vorgang angelegt.

Übernommen werden aktuelle Preise, Laufzeiten und Startaktionsbedingungen aus
Köln sowie das Branding. Keine Kopie von Mitgliedern, Rechnungen, Chats,
Inhalten, Einladungen, individuellen Textüberschreibungen oder Aktionsnutzung.
Jedes neue Netzwerk erhält eine eigene ID und eine eigene Startaktionskennung.
Alle Portalmodule stehen zur Verfügung. Sportfunktionen benötigen wie bisher
eine gesonderte Konfiguration durch den Initiator.

## Suchmaschinen und KI-Integrität

- Öffentliche Übersicht und Sitemap enthalten nur tatsächlich aktive Netzwerke.
- Nicht angelegte und unbekannte Stadtseiten liefern 404, keine Scheinangebote.
- Servergerenderte Texte, eigene Titel, Beschreibung und kanonische URL.
- Strukturierte Service- und FAQ-Daten entsprechen sichtbaren Inhalten.
- Klar benannter privater Betreiber; keine behauptete städtische Trägerschaft.
- Neue Seiten erklären den Aufbauzustand. Keine erfundenen Mitglieder,
  Bewertungen, Erfolgsmeldungen, Aufträge oder Veranstaltungen.
- Generisches KI-Symbolbild ist als solches bezeichnet, keine falsche Stadtkulisse.
- Login, Registrierung und private Portale bleiben von der Indexierung ausgenommen.

Die Struktur verbessert Lesbarkeit und Auffindbarkeit. Sie garantiert keine
Platzierung bei Suchmaschinen oder eine Empfehlung durch KI-Suchdienste.
Langfristig sollen tatsächlich vorhandene lokale Angebote und redaktionelle
Inhalte ergänzt werden; 50 reine Namensvarianten sind keine SEO-Erfolgsstrategie.
