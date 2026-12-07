# Stripe-SEPA: isolierter Integrationsnachweis

Stand: 7. Dezember 2026. **Keine Produktionsfreigabe.**

## Umgebung

- Echte Stripe-Sandbox, ausschließlich offizielle Stripe-Test-IBANs, synthetische `example.test`-Kontakte.
- Echte Portal-HTTP-Routen für Registrierung, Verifizierung, Anmeldung, Preisquote, Buchung und Mandats-Checkout. E-Mail-Versand im isolierten Prozess ersetzt; keine Mail an Mitglieder.
- Offizielle Stripe CLI 1.56.0 für signierte Rückmeldungen an die lokale API. Keine Produktionsdatenbank, keine SendGrid-Zugangsdaten.
- Testlauf `e334b1d6-84e4-43e4-80dd-9944d2016293`. Stripe-Objekte bleiben zur Nachprüfung im getrennten Sandbox-Konto.
- Getrennte beschränkte Test-/Live-Schlüssel benutzergebunden verschlüsselt außerhalb von Git gespeichert. Beide rein lesend authentifiziert (HTTP 200). Keine Live-Finanzobjekte erstellt.

## Beobachtete Ergebnisse

| Prüfung | Ergebnis |
| --- | --- |
| Reguläres gehostetes SEPA-Mandat | Checkout abgeschlossen; echtes `setup_intent.succeeded`; genau ein Aboplan |
| Erste Rate | 1.178 Cent brutto bezahlt; Portal zählt eine Rate, nicht den Jahresbetrag |
| Vertragslaufzeit mit Stripe Test Clock | Genau zwölf bezahlte Raten, Summe 14.136 Cent; Schedule `completed`, Subscription `canceled`; auch im simulierten 13. Monat nur zwölf Rechnungen |
| Verzögerter Einzug | Zunächst `collecting`/offen, keine falsche Fehlermeldung; später echte bezahlte Rate |
| Abgelehnte Lastschrift | Echte `invoice.payment_failed`-Rückmeldung; Rate fehlgeschlagen, Gesamtzahlung überfällig, nicht bezahlt |
| Erstattung | Echte `charge.refunded`-Rückmeldung; Rate und Buchung im Prüfstatus |
| Rücklastschrift/Streitfall | Echte `charge.dispute.created`-Rückmeldung; Prüfstatus, nicht bezahlt |
| Widerrufenes Mandat | Echte `mandate.updated`-Rückmeldung; Meldung „Mandat nicht mehr aktiv“ und fehlgeschlagene Rate |
| Doppelzustellung | Eine echte Stripe-Rechnung zweimal mit gültiger lokaler Testsignatur zugestellt; weiterhin zwölf Raten und derselbe Gesamtstatus |
| Gefälschte Rückmeldung | HTTP 400; Auftrag unverändert |
| Eigentümergrenze | Fremder Betreiberzugang kann den persönlichen Checkout nicht öffnen (HTTP 404) |
| Wiederholter Checkout-Aufruf | Identische Sitzung wiederverwendet, keine zweite Buchung |
| Verlorene Erstattungsrückmeldung | Separater Prozess mit neuem Code rekonstruiert alten „bezahlt“-Stand und erkennt tatsächliche Stripe-Erstattung rein lesend; funktioniert auch bei ausgeschalteten Neuanmeldungen |
| Speicherung | JSON-Speicherung und Wiederherstellung erhalten Monatsauftrag und Prüfstatus |
| Bestandsbuchung | Synthetische ältere Jahresbuchung während des gesamten Laufs unverändert verglichen; Produktionsbuchungen nicht berührt |

Der erste Testvergleich für Doppelzustellung war zu strikt: Stripe liefert beim erneuten Abruf einen aktualisierten Rechnungslink. Der finanzielle Stand blieb identisch. Der Test vergleicht jetzt Rechnungs-ID, Betrag, Perioden und Status statt des kurzlebigen Links. Ein zweiter Vergleich wurde auf JSON-normalisierte Werte korrigiert, da JSON optionale `undefined`-Eigenschaften erwartungsgemäß weglässt. Ein separater echter Probeablauf bestätigte beide Schutzfunktionen.

Beim Test des Mandatswiderrufs fiel außerdem auf, dass eine nachfolgende Vertragsbeendigung den Prüfstatus verdecken konnte. Der neue Code erhält `review`; Regressionstest vorhanden. Der laufende ursprüngliche Sandbox-Prozess enthielt noch den älteren Code. Diese Korrektur wurde deshalb gesondert automatisiert geprüft und ist noch nicht veröffentlicht.

## Automatisierte Prüfung

- 317 Backend-Tests in 50 Dateien bestanden, darunter 36 SEPA-Tests.
- 84 Web-Tests bestanden.
- Backend-Build und Test-Typprüfung bestanden; Web-Produktionsbuild bereits im vorausgehenden Integrationsschritt bestanden.
- Wiederholbare Werkzeuge: `apps/api/scripts/sepa-sandbox.cjs` und `apps/api/scripts/sepa-reversal-probe.cjs`. Beide lehnen Live-Schlüssel und Produktionsdatenbank-/Mail-Konfiguration ab.

## Noch keine Freigabe

Live-Rückmeldungen und serverseitige Geheimnisse sind noch nicht in der Produktion eingerichtet. Stripe-Rechnungsangaben, Versand, Vorabankündigung und die endgültige Darstellung im produktiven Konto müssen geprüft werden. Keine bestehende Buchung automatisch auf SEPA umstellen. Keine echte Kundenzahlung zum Test auslösen.
