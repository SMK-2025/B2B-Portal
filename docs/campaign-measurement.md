# Kampagnenmessung nach Domainwechsel

Budgetrahmen: 1.000 EUR / 30 Tage. Ziel: höchstens 10 EUR pro neuem zahlendem Mitglied. Keine Kampagne wird durch diese Implementierung aktiviert.

## Verbindliche Definitionen

- Kampagnenlink, z. B. `https://unternehmer-netzwerke.de/?utm_source=linkedin&utm_medium=paid_social&utm_campaign=linkedin-mitglieder-2026-12&utm_content=unternehmen-video-a`.
- Interne Zuordnung ausschließlich nach separater Kampagnen-Einwilligung; 30-Tage-Fenster, erster gültiger Kampagnenbesuch. Keine nachträgliche Zuordnung alter Konten oder geräteübergreifendes Fingerprinting.
- Browserbesuch, Registrierungsöffnung, neues Konto, E-Mail-Bestätigung, Buchung, Mandat und bestätigte positive erste Zahlung sind unterschiedliche Stufen.
- Eine Person mit mehreren Stadtnetzwerken zählt einmal. Bestandskonto-Erweiterungen, kostenlose Mitgliedschaften und bloß verarbeitete/ausstehende Abbuchungen sind keine neue bezahlte Conversion.
- Zahlungsdaten werden nur aus Portalbestellungen und deren intern zugeordneten Rückmeldungen gelesen. Keine Stripe-Zugriffe und keine Änderung bestehender Buchungen, Verträge, Netzwerke oder Rechtsfall-Check-Verbindungen.
- Keine Zahlungen oder Kontoidentitäten an Google oder LinkedIn. GA4 misst öffentliche Seiten und Einstiegs-Klicks, nicht die bezahlte Conversion. `membership_start` darf nicht als zahlendes Neumitglied interpretiert werden.
- Kostenwerte aus LinkedIn müssen als tatsächliche Tagesausgaben erfasst werden. Budget ist keine Ausgabe. Unvollständige Tageswerte ergeben nur eine vorläufige Teilkennzahl. Ohne Zahlung oder Kostenwert keine CPA-Zahl. 10 EUR sind Ziel, keine Zusage.

## Betrieb

Eigene additive Tabellen `un_campaign_visits` und `un_campaign_spend`; 90 Tage Einzelzuordnung, stündliche Bereinigung. Öffentliches Erfassen ist durch bestehendes API-Limit geschützt. Roh-UTMs sind auf feste alphanumerische Kampagnencodes beschränkt. Widerruf löscht die verfügbare Zuordnung. Ohne Einwilligung keine Kampagnenkennung im Browser. Operator-API nur für `platform_admin`, keine PortalStore-Synchronisierung durch Reporting-Anfragen.

## Externe Abnahme vor Werbestart

1. GTM Version 5 live: neue und alte Domain erlaubt, Einwilligungs-/Privatbereichssperre unverändert. Kein zweiter manueller Bibliotheksloader; automatischer Seitenaufruf global vor Initialisierung auf false gesetzt. Browser-Zwischenspeicher vor finaler Abnahme berücksichtigen.
2. GA4 derselbe Stream G-6CM073DSVV, Website-URL auf neue Domain geändert. Historie erhalten.
   Google-Tag-Container GTM-PWSJN2K6 Version 4: automatischer Seitenaufruf ausgeschaltet, damit die kontrollierte Seitenzählung nicht verdoppelt wird.
3. Search Console neue URL-Präfix-Property bestätigt; Sitemap erfolgreich mit 102 erkannten Seiten eingereicht am 11.12.2026. Bisherige GA4-Verknüpfung zeigt noch auf die alte Property und muss gesondert ersetzt werden; alte Search-Console-Property nicht löschen.
4. GA4 Echtzeit und Ablehnungs-/Widerrufsverhalten prüfen; tatsächliche Kampagnenkennungen sind im internen Dashboard, nicht aus Google-UTM-Rohdaten abgeleitet.
5. Testumgebung: Kampagnenbesuch → neue Registrierung → E-Mail → Buchung → Testmandat → bestätigte Testzahlung. Duplikat-Rückmeldung, Ablehnung, Fehler, Rücklastschrift, Erweiterung und fremdes Stripe-Portal prüfen. Niemals echte Abbuchung als Test auslösen.
6. LinkedIn-Anzeigenkonto/Konversionsoptimierung und Kostenerfassung noch separat einrichten. Kein Insight-Tag/CAPI wird hier heimlich aktiviert. Kampagne bleibt bis zur Gesamtfreigabe aus.
