# Erweiterte Stadtnetzwerk-Mitgliedschaften

## Vertrag und Umfang

- 1–9 beitragspflichtige Städte: je 9,90 EUR netto/Monat. Ab zehn ausgewählten Städten alle aktiven Stadtnetzwerke für 149 EUR netto/Monat.
- Jede bestätigte Erweiterung beginnt eine neue gemeinsame zwölfmonatige Laufzeit für das ausgewählte bezahlte Stadtpaket. Keine freiwilligen Mehrbeiträge.
- Vereins-/geschlossene Netzwerke, beitragsfreie HQ-/Premiumzugänge, bestehende Konten, Passwörter, Profile und netzwerklokale Chats bleiben unverändert.
- Eigentümer, Unternehmen, aktiver Stadtkatalog und Tarif werden serverseitig bestimmt. Keine Buchung für Besucher/Betreiber oder unbestätigte Konten; lokale Sperren gelten weiterhin.

## Abschluss, Mandat und dauerhafte Ablösung

GET /payments/city-membership/sources und options sowie POST quote sind lesend.
POST book erfordert aktuellen Quellen-/Konditionenhash, eindeutigen Buchungsschlüssel, Rechnungsdaten und ausdrückliche Bestätigung von Preis, neuer Gesamtlaufzeit, SEPA und E-Rechnung. AGB werden unveränderlich versioniert.

b2b_city_expansions speichert jeden Vorgang dauerhaft. Account-/Unternehmenssperre und Eindeutigkeitsindex verhindern parallele Buchungen/Doppelklicks. Ein neues portalbezogenes Stripe-Checkout erfasst das Mandat; keine Übernahme aus anderen Portalen. Die Rückkehr führt ins bestehende ursprüngliche Mitgliedskonto.
Ein offenes Mandat gewährt keine neuen Zugänge und startet keinen Einzug.
Nach 24 Stunden verfällt ein unvollständiger Vorgang ohne Altvertragsänderung.

Erst nach kanonischer Stripe-Prüfung von Portal, Buchung, Kunde, Zahlungsmittel und Mandat: Originalverträge und Rechnungen erneut prüfen, gültige Korrektur-PDFs erstellen, Ablösung atomar festschreiben, neue Zugänge projizieren und Belege versenden. Die Ablösung verwendet dieselben PostgreSQL-Sperren wie Rechnungs-/Einzugsreservierungen sowie die bestehende Jahresrechnungssperre. Ein bereits gestarteter Einzug verhindert die Ablösung bis zur Klärung.

## Guthaben und gemeinsame Abrechnung

Nachweislich bezahlte ungenutzte Zeiträume werden tagegenau und centgenau angerechnet, mit Originalbezug auf separaten Korrekturbelegen (ZUGFeRD Typ 381). Original-PDFs und Zahlungsreferenzen werden niemals überschrieben. Restguthaben aus früheren Erweiterungen wird fortgeführt. Neue Monatsrechnungen weisen Anrechnungen und den tatsächlich einzuziehenden Restbetrag aus. Vollständig verrechnete Rechnungen lösen keinen PaymentIntent aus.

Eigene Kalenderrechnungen, gemeinsame Lastschrift für die Stadtmitgliedschaften, Einstieg anteilig plus erster voller Monat gemeinsam; anschließend Einzugsauftrag am letzten Freitag für den Folgemonat. Bankbearbeitung kann die Belastung verschieben. Rechnungsmail und Vorankündigungsfrist gehen dem Einzug voraus.

Unklare Zahlungen, abweichende Altverträge, Erstattungsüberschuss oder fehlende PDF-Validierung verhindern den automatischen Abschluss. Unklarer Mailversand wird nicht blind wiederholt: Status Prüfung und keine neuen Einzüge.
Rückbuchungen alter angerechneter Zahlungen halten auch die Nachfolgepakete an.
Rechtsfall-Check-Schlüssel, Objekte und Zahlungsabläufe bleiben getrennt.

## Betrieb und Wiederaufnahme

Alle 30 Sekunden Wiederaufnahme aus dauerhaftem Buchungsregister; idempotente Projektion verändert keine späteren Betreiberentscheidungen oder Sperren. Abgelöste Pakete sind keine Zugangsquellen mehr. Belege nur für das eigene Konto.
Mitglieder sehen offene, aktive, ersetzte, beendete und zu prüfende Buchungen sowie Korrekturbelege in Mitgliedschaft & Rechnungen.

Freischaltung nur für diese Funktion mit CITY_EXPANSION_ENABLED=true, zusätzlich zu vorhandenen SEPA-/Kalenderfreigaben und funktionsfähigem Rechnungsregister.
Zurücknehmen verhindert neue Abschlüsse; akzeptierte Pakete und deren Abgleich werden nicht gelöscht.

## Abnahme 09.12.2026

- API-Gesamtlauf 522 Tests / 74 Dateien bestanden, Web 117 Tests bestanden; API-/Web-Typprüfung und produktiver Frontend-Build bestanden.
- Isolierte Komplettabläufe: Abschluss, Mandat, Credits, zwölf Monatszeiträume, Wiederholung, parallele Buchung, Mandatsabbruch, PDF-Fehler, fremdes Portal/Konto, nationale Schwelle, Restguthabenfortführung, unklarer Mailversand und Erhalt von Clubvertrag/Passwort/Betreibersperre.
- Echter PostgreSQL-Test mit zwei Verbindungen: zwölf konkurrierende Ablösungs-/Einzugsreservierungen, genau ein Gewinner; zufälliges Testschema anschließend entfernt, keine Produktivdatensätze verändert (scripts/expansion-pg-probe.ts).
- Drei echte PDF/A-/ZUGFeRD-Belege nativ validiert und visuell geprüft: Korrektur, Teilanrechnung, vollständige Anrechnung (scripts/expansion-pdf-probe.ts).
- Echter Stripe-Testmodus (scripts/expansion-stripe-probe.cjs): Hosted-Checkout erzeugt und wiederverwendet, synthetisches Mandat über Stripe-Testtoken bestätigt, Korrektur-PDF validiert, Restbetrag 32,13 EUR im Test eingezogen und kanonisch als bezahlt zurückgemeldet. Hosted-UI nicht als echte Person unterschrieben; signierter Webhookweg separat automatisiert geprüft. Kein Live-PaymentIntent, keine echten Mitgliedermails, keine Produktionsdatenänderungen durch Tests.

Vor Freischaltung finalen Commit und beide Produktionsbereitstellungen prüfen.
Keine echte kostenpflichtige Mitgliederbuchung als Live-Test auslösen.

## Bereitstellungsbereinigung

Am 09.12.2026 wurde ausschließlich die Git-Verknüpfung des ungenutzten
Vercel-Altprojekts `b2-b-portal-api-api` getrennt. Es hatte nur seine
Vercel-Standarddomain und keine Portaldomain; der dortige NestJS-Buildfehler
bestand bereits vor diesem Release. Einstellungen und Historie bleiben
erhalten. Keine Nutzer-/Buchungsdaten wurden gelöscht. Das aktive Frontend
`b2-b-portal-api`, seine Portaldomains und die Railway-API bleiben angebunden.
Der anschließend neue Commit muss alle für das Portal zuständigen Checks
erneut durchlaufen, bevor zusammengeführt und freigeschaltet wird.
