# Betreiber-Benachrichtigungen

## Verhalten

- Echte Glocke auf allen Betreiberseiten; Aktualisierung alle 30 Sekunden, bei Rückkehr zum Fenster und nach Änderung des Lesestatus.
- Neueste 200 Hinweise aus allen Netzwerken: Registrierungen, Mitgliedsbuchungen, bestätigte Zahlungseingänge, Prüfungen, Beiträge und Veranstaltungen.
- Monatliche SEPA-Zahlungen kommen zusätzlich aus dem bestehenden Kalender-Zahlungsprotokoll. Nur zugeordneten Portal-Mitgliedsbuchungen wird gefolgt; keine Stripe-Abfrage und kein Einzug durch diese Funktion.
- Nutzerübersicht lässt sich direkt aus einer Meldung öffnen. Beiträge und Veranstaltungen verlinken ins jeweilige Netzwerk.
- „Alle als gelesen markieren“ speichert den Lesestand beim jeweiligen Betreiber. Neuere Ereignisse bleiben ungelesen. Offene Prüfungen bleiben separat bestehen.
- Netzwerkkarten: gesperrte ans Ende, Bayer 04 innerhalb der nicht gesperrten Netzwerke fest zuerst, danach Anzahl ungelesener Hinweise absteigend; Gleichstand alphabetisch.
- Bei nicht verfügbarer Zahlungsprüfung bleibt das übrige Portal bedienbar und zeigt einen ausdrücklichen Hinweis.

## Grenzen und Bestandsschutz

Keine privaten Chats, Kontaktinhalte oder persönlichen Videotermine im Betreiberfeed. Nur Plattformbetreiber dürfen die Endpunkte lesen oder den Lesestand setzen. Keine Änderung von Konten, Verträgen, Netzwerkzugängen, Beträgen, Mandaten oder Zahlungsberechtigungen. Keine Änderung an Rechtsfall-Check.

Bei wiederholtem Abgleich desselben Zahlungsergebnisses bleibt der vorhandene Änderungszeitpunkt stabil. Andernfalls würden unveränderte Zahlungen jede Minute erneut als neue Meldungen erscheinen. Zahlungsstatus, Referenzprüfung und Klärungssperren sind unverändert.

## Prüfung

- 532 API-Tests erfolgreich, mit zwei parallelen Testprozessen und 20 Sekunden maximaler Testlaufzeit.
- 126 Webtests erfolgreich, einschließlich Sortierregeln und Betreiberintegration.
- API- und Web-Typprüfung erfolgreich; produktiver Web-Build erfolgreich.
- Kompilierte Nest-Anwendung startet mit genau einer gemeinsam genutzten Kalender-Protokollinstanz, ohne Produktivzugangsdaten.
- Browserprüfung mit simulierten Daten bei 1440 und 390 Pixeln: Sortierung, Zähler, Dialog, Nutzerübersicht, Lesestatus, keine horizontale Überbreite.
- Ein vorhandener SEPA-Test hatte eine reale Datenbankuhr mit einem simulierten Neustartdatum vermischt. Nur der Test setzt nun ausdrücklich den Ablauf der bestehenden Zwei-Minuten-Sicherheitssperre voraus; keine Änderung der Abbuchungslogik.

Es wurden keine Produktivdatensätze geändert, E-Mails verschickt oder echten Zahlungen ausgelöst.
