# Kalender-SEPA – Prüfstand 9. Dezember 2026

**Lokal integriert und in der getrennten Stripe-Sandbox geprüft. Noch keine neue Produktionsfreigabe. Bestandsbuchungen und die Rechtsfall-Check-Anbindung wurden nicht verändert.** Dieser Stand ergänzt und ersetzt die überholten Planungsabschnitte in STRIPE_SEPA.md; das alte Zwölf-Raten-Stripe-Rechnungsmodell wird nicht für neue Kalenderbuchungen aktiviert.

## Umgesetzter Ablauf

- Zwölf Monate Vertragslaufzeit, tagesgenaue erste/letzte Kalendermonate in Europe/Berlin; voller Folgemonat gemeinsam mit dem Einstieg, danach Einzugsauftrag am letzten Freitag für den Folgemonat. Bankbearbeitung ist nicht mit dem Einreichungstag gleichzusetzen.
- Getrennte, dauerhafte Rechnungs- und Einzugsdatensätze; gemeinsame Rechnungsequenz, unveränderte Jahresrechnungen. Teilbeträge unter 0,50 EUR werden ohne Preiserhöhung zusammengefasst.
- Eigene ZUGFeRD-/PDF-A-Monatsrechnungen, bestätigter Versand vor Einreichung, mindestens zwei Kalendertage Vorankündigung. Kein zusätzlicher Jahresbeleg und keine neuen Stripe-Aborechnungen.
- Registrierung zeigt serverberechneten Kalenderplan und Gesamtpreis. Stadtauswahl ändert den Plan und setzt die Preiszustimmung zurück. Zeitraumbeginn, Gesamtpreis, PDF-Zustimmung und separate Zahlungszustimmung werden serverseitig geprüft.
- Im persönlichen Konto erscheinen eigene Monats-PDFs und der getrennte Einzugsstatus. Downloads sind auf den Buchungsinhaber begrenzt. Frühere Buchungen bleiben in ihrer alten Darstellung erhalten.
- Versionierter Vertragsentwurf `/agb/stand-2026-12-09-sepa-kalender`; archivierte Fassungen unverändert. Technische Umsetzung ersetzt keine rechtliche Prüfung der Vertragsfassung.
- Wenn das dauerhafte Rechnungs-Ledger nicht initialisiert werden kann, bleiben neue SEPA-Buchungen gesperrt; das übrige Portal startet weiter.

## Gefundene und behobene Fehler

1. Registrierung sendete die neu erforderliche Kalender-Gesamtsumme und PDF-Zustimmung noch nicht korrekt und zeigte zwölf gleich hohe Raten. Anzeige und Übermittlung korrigiert.
2. Mandatsverarbeitung setzte Referenzen vor Abschluss sämtlicher Prüfungen. Bei Ablehnung bleiben sie nun unverändert; eine gültige Wiederholung bleibt möglich.
3. Echte Stripe-Ablehnung setzt `payment_intent.payment_method=null`. Der kanonische Fehlerdatensatz enthält die tatsächlich versuchte Zahlungsart. Dieser eng begrenzte Rückfall wird nur bei `requires_payment_method` verwendet; fremde Zahlungsarten bleiben gesperrt.
4. Rechnungsversandstatus und Zahlungseingang werden getrennt angezeigt. Ein versendeter Beleg ist keine bezahlte Rate.

## Reale Sandbox-Proben

Offizielle synthetische Zahlungsmethoden `pm_sepaDebit_success_de` und `pm_sepaDebit_failed_de`; ausschließlich `*_test_*`-Zugang. Keine Produktionsdatenbank, keine SendGrid-Schlüssel, keine persönlichen Mitgliedsdaten. E-Mails werden nur im isolierten Prozess erfasst. Testwerkzeug lehnt Live-Zugänge ab.

Abschließender Lauf: `32949c2e-1c81-43f4-9c98-1637a40d3c4c`.

| Fall | Stripe-Ergebnis | Portal-Ergebnis | Belege |
|---|---|---|---|
| Erfolg, 2.053 Cent | `succeeded`, `pi_3UkgEFLUb7Y5nZdV1jftvskd` | `active`, nicht das gesamte Vertragsjahr bezahlt | zwei eigene PDF/A-/ZUGFeRD-validierte Rechnungen |
| Ablehnung, 2.053 Cent | `requires_payment_method`, `pi_3UkgElLUb7Y5nZdV0wQ7PErS` | `payment_failed` | zwei eigene validierte Rechnungen; keine zweite Abbuchung als Reparatur |

Der gehostete Checkout wurde jeweils tatsächlich angelegt und bei Wiederholung dieselbe Sitzung zurückgegeben. Mandatserteilung erfolgte im automatisierten Probeablauf separat über die offizielle Test-PaymentMethod und SetupIntent-API, nicht durch einen echten Kunden im Browser. Setup und Zahlungsstatus wurden kanonisch aus Stripe abgefragt. Signatur-/Webhook-Prüfungen werden zusätzlich automatisiert geprüft; der neue Ereignisumfang des Live-Endpunkts ist noch nicht bestätigt.

## Rechnungsprüfung

Produktionsgenerator mit Ghostscript 10.08.0, Temurin JRE 17 und Mustang CLI 2.26.0 (dieselbe Mustang-Version wie im Container), ausschließlich portable Werkzeuge im Arbeitsordner. Downloads gegen veröffentlichte SHA-256-Prüfsummen geprüft; keine Systeminstallation.

Drei synthetische Muster: Einstieg 22.–31.12.2026 (3,80 EUR), voller Januar 2027 (11,78 EUR), Schluss 1.–21.12.2027 (7,98 EUR). Alle erfolgreich als PDF/A und ZUGFeRD validiert, jeweils eine Seite. Gerenderte RGB-Seiten visuell geprüft: keine Überlagerung, keine abgeschnittenen Texte. PNG-Alpha-Ausgabe zeigte Darstellungsartefakte; RGB-Neurendering war sauber, das PDF selbst wurde nicht verändert.

Werkzeuge: `apps/api/scripts/calendar-invoice-validate.cjs`, `apps/api/scripts/calendar-sepa-probe.cjs`. Letzteres prüft mit `CALENDAR_PROBE_VALIDATE_PDF=yes` den echten Generator, sonst nur die Provider-Logik.

## Frontend-Prüfung

Isolierte React-Vorschau ohne echte Registrierung und ohne Produktivzugriff: 1 Stadt, 2 Städte, alle 10 Teststädte; 9,90 / 19,80 / 149 EUR netto. Kalender-Gesamtpreis, Erst-Einzug und Zurücksetzen der Zustimmung geprüft. Wechsel zur Jahresrechnung bleibt möglich. Synthetische Übermittlung enthält alle Kalender- und Einwilligungsfelder. 390-Pixel-Ansicht ohne horizontalen Überlauf geprüft. Keine echten Verträge abgeschlossen.

## Vor Aktivierung noch erforderlich

Abschließende lokale Regression: 437 Backend-Tests in 68 Dateien und 107 Frontend-Tests bestanden. Backend-Build, Backend-Test-Typprüfung und Frontend-Typprüfung erfolgreich. Die lokale Vorschau wurde beendet. Browser-Liveprüfung bestätigt: Portal-Endpunkt aktiv mit genau zwölf bisherigen Ereignistypen; Rechtsfall-Check separat aktiv mit sieben Ereignistypen. Noch keine Stripe-Live-Konfiguration geändert.

1. Abgegrenzte Veröffentlichung mit vollständigen Build-/Regressionstests; sämtliche bisherigen Video-, Profil- und Netzwerkfunktionen erhalten.
2. **Erledigt nach ausdrücklicher Freigabe am 9. Dezember:** Live-Endpunkt `we_1Uk6cYPzsWudZCTYZap8bXSC` um `payment_intent.processing`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled` erweitert. Alle zwölf bisherigen Typen erhalten; Oberfläche bestätigt 16 aktive Typen. Rechtsfall-Check separat unverändert aktiv mit sieben Typen. Endpoint-URL, Signaturgeheimnis und API-Version unverändert. Vier signierte, ausdrücklich nicht zuordenbare synthetische HTTP-Testmeldungen erhalten 200/`received:true`; manipulierte Nutzlast erhält 400. Keine Finanzobjekte erstellt, keine Buchung zugeordnet oder verändert. Dies prüft Konfiguration/HTTPS/Signatur, nicht die noch unveröffentlichte Kalender-Zahlungslogik an einem realen Auftrag. Wiederholbar mit `apps/api/scripts/calendar-webhook-smoke.cjs`.
3. Live-Berechtigungen, Gläubiger-ID und Rückmeldeumfang prüfen. `STRIPE_SEPA_ENABLED`, `STRIPE_SEPA_CALENDAR_ENABLED` und `STRIPE_SEPA_COLLECTIONS_ENABLED` erst bewusst nach erfolgreicher Abschlussprüfung aktivieren.
4. Keine Bestandsaufträge migrieren, keine reale Lastschrift zum Test auslösen. Neue Verträge benötigen ausdrückliche Kalender- und Mandatsbestätigung.
