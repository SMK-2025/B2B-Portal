# Monatliche SEPA-Zahlung – kontrollierte Einführung

Stand: 7. Dezember 2026. **Technisch vorbereitet, nicht für echte Buchungen freigeschaltet.** Die persönliche Verifizierung wurde erledigt; SEPA ist im Live-Konto als aktiviert geprüft. Keine Bestandsbuchung wurde umgestellt, keine echte Lastschrift angelegt. Ein lokaler Mock-Test ersetzt keinen Stripe-Testmodus-End-to-End-Test.

## Aktueller Integrationsstand

- Ein eigener beschränkter Testschlüssel wurde in der bereits vorhandenen, getrennten Sandbox eingerichtet: `Unternehmer-Netzwerke SEPA Sandbox 2026-12-07`. Der bisherige Schlüssel blieb unverändert. Neue API-Authentifizierung gegen den Preis-Endpunkt erfolgreich (HTTP 200); noch kein vollständiger Zahlungs-/Webhook-Test.
- Der Testschlüssel ist außerhalb des Git-Repositories benutzergebunden per Windows-DPAPI verschlüsselt abgelegt. Kein Schlüssel steht in Git oder den Protokollen. Der temporäre, nur lokal erreichbare Übergabedienst wurde beendet.
- Der Live-Schlüssel `Unternehmer-Netzwerke SEPA Live 2026-12-07` ist mit sechs Schreib- und sechs Leseberechtigungen vorbereitet, aber noch nicht fertig erstellt: Stripe fordert nach der E-Mail-Bestätigung zusätzlich einen Authenticator-Code. Keine Auszahlungs-, Überweisungs- oder Erstattungsrechte.
- Weder Test- noch Live-Zugang wurde in die laufende Produktionsumgebung eingetragen. Der Produktionsschalter bleibt aus. Die vollständigen Sandbox-Prüfungen und der Live-Webhook stehen noch aus.

## Vertrags- und Preisgrenzen

- Nur ausdrücklich gewählte neue zwölfmonatige Selbstzahlerbuchungen ohne feste Saison-/Gratiszeiträume. Zentrale Finanzierung, kostenlose Startaktionen und Betreiber-Serviceaufträge bleiben unverändert.
- 1–9 Stadtnetzwerke: 9,90 EUR netto je Stadt/Monat. Ab 10 Städten: 149 EUR netto/Monat für alle eigenen Stadtnetzwerke. Vereins- und geschlossene Netzwerke bleiben außen vor.
- Keine monatliche Kündigung und keine automatische Verlängerung. Vorhandene Servicezeiträume werden nicht verändert.
- Deutschland-Rechnungsadressen, 19 % Umsatzsteuer. Beispiel: 9,90 EUR netto + 1,88 EUR MwSt. = 11,78 EUR brutto monatlich, insgesamt 141,36 EUR. Die jährliche Rechnungszahlung beträgt wegen der anderen Rundungsbasis 141,37 EUR.
- Mandat innerhalb 24 Stunden nach verbindlicher Buchung abschließen. Erste Rate nach Mandat, anschließend elf weitere Monatsraten. Unvollständige Mandate sind im Konto fortsetzbar; danach Betreiberprüfung, keine heimliche erneute Buchung.
- Monatliche Stripe-Rechnungen statt zusätzlicher Jahres-ZUGFeRD-Rechnung. Stripe-Rechnungsversand, Anbieterangaben, Steuern, Nummernkreise und Vorabankündigungen sind vor Freigabe im Stripe-Konto zu konfigurieren und fachlich zu prüfen. Die bestehende Jahres-E-Rechnungspipeline bleibt unberührt.

## Technischer Ablauf

1. Serverquote bietet SEPA nur bei gesetzter Freischaltung **und** vorhandenen serverseitigen Schlüsseln an.
2. Buchung speichert Monatsrate, Rundung, Gesamtbetrag, Einwilligungs-/AGB-Version und unveränderte Vertragslaufzeit. Keine IBAN im Portal.
3. Eigentümergeschützter `POST /api/payments/orders/:id/sepa-checkout` erstellt ausschließlich ein Stripe-Checkout-Setup zur Mandatserfassung (keine Zahlung). Rückkehr nach `/portal/netzwerk/:slug/konto?sepa=...` öffnet die Abrechnungsrubrik, bestätigt aber keine Zahlung.
4. Signierte Rückmeldung plus kanonische Stripe-Abfragen verifizieren Kunde, SetupIntent, wiederverwendbares aktives SEPA-Mandat und Zahlungsart. Erst dann entsteht ein auf zwölf Monatsraten begrenzter Subscription Schedule mit `end_behavior=cancel`.
5. Monatsrechnungen werden anhand ihrer Rechnungs-ID idempotent abgeglichen. Eine bezahlte Rate markiert nicht das ganze Jahr bezahlt. Fehlgeschlagene, rückerstattete oder strittige Zahlungen erhalten eigene Zustände. Unklare Anlageversuche werden nicht blind wiederholt.
6. Alle fünf Minuten werden bis zu zehn Buchungen rollierend mit Stripe abgeglichen. Der Abgleich bleibt für bestehende SEPA-Buchungen aktiv, auch wenn die Neuanmeldung per Freischalter deaktiviert wird. Offene, noch verarbeitete SEPA-Rechnungen werden nicht pauschal als fehlgeschlagen markiert.

## Konfiguration (ausschließlich Backend)

```text
STRIPE_SEPA_ENABLED=false
STRIPE_SECRET_KEY=<Test- bzw. später Live-Schlüssel>
STRIPE_WEBHOOK_SECRET=<passendes Endpoint-Signaturgeheimnis>
PUBLIC_WEB_URL=https://unternehmer-netzwerke.de
```

Keine Schlüssel in Git, öffentliche Umgebungsvariablen, Chat, Screenshots oder Logs übernehmen. Test- und Live-Schlüssel sowie Webhook-Geheimnisse getrennt verwenden. API-Version: `2025-06-30.basil`.

Webhook-URL: `https://portalapi-production-c9ea.up.railway.app/api/payments/stripe/webhook`.

Zu abonnierende Events: `checkout.session.completed`, `setup_intent.succeeded`, `invoice.paid`, `invoice.payment_failed`, `invoice.finalization_failed`, `invoice.voided`, `invoice.marked_uncollectible`, `charge.refunded`, `charge.dispute.created`, `mandate.updated`, `customer.subscription.updated`, `customer.subscription.deleted`.

## Freigabecheck – noch offen

- Erledigt: Kontoinhaber hat Ausweis-/Selfie-Prüfung durchgeführt; SEPA ist aktiviert. Offen: zusätzliche Authenticator-Bestätigung für die Live-Schlüsselerstellung persönlich abschließen. Sicherheitsprüfungen dürfen nicht umgangen werden.
- Testschlüssel und Test-Webhook sicher hinterlegen; Stripe-Rechnungsangaben und SEPA-Bestätigung/Vorabankündigung konfigurieren.
- Im isolierten Testbetrieb regulären Einzug, verzögerte Zahlung, Ablehnung, Rücklastschrift, Widerruf, Erstattung, Doppelzustellung, ausbleibende Rückmeldung und exakt zwölf Raten mit Test Clock prüfen. Kein echter Kunde/keine echte Bankverbindung.
- Vertrags-/Datenschutzhinweise und Rechnungsgestaltung fachlich prüfen; insbesondere bestehende Empfehlungsguthaben vor einem Wechsel des Zahlungswegs berücksichtigen. Keine automatische Umstellung oder Verrechnung von Bestandsbuchungen.
- Erst danach Live-Schlüssel und eigenen Live-Webhook konfigurieren; Produktionsschalter bewusst aktivieren. Vor Freigabe ist die Option unsichtbar und serverseitig gesperrt.
- Nach Freigabe kontrollierte erste neue Buchung überwachen. Fehler im Abgleich/`review`-Status im Stripe-Dashboard prüfen; niemals durch manuelles „Jahr bezahlt“ oder eine zweite Jahresrechnung überspielen.

## Rücknahme

`STRIPE_SEPA_ENABLED=false` sperrt neue SEPA-Buchungen, beendet aber keine bereits vereinbarten Einzüge. Bestehende Mandate, Rechnungen, Signaturrückmeldungen und Abgleich nicht entfernen. Bei Zahlungsproblemen gezielt in Stripe prüfen; keine erneute Abbuchung als vermeintliche Reparatur auslösen.

## Primärquellen

- https://docs.stripe.com/payments/sepa-debit (SEPA Core, kein SEPA B2B)
- https://docs.stripe.com/api/subscription_schedules/create?api-version=2025-06-30.basil
- https://docs.stripe.com/api/invoices/object?api-version=2025-06-30.basil
- https://docs.stripe.com/events/manage-webhook-endpoints
