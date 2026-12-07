import { LegalPage, LegalSection } from "./legal-page";


export function AgbContent({current=false,cityPackages=false}:{current?:boolean;cityPackages?:boolean}) {
  return <LegalPage eyebrow="VERTRAGSBEDINGUNGEN" title="Allgemeine Geschäftsbedingungen" intro={current?"Bedingungen für die geschäftliche Nutzung der Partnerportale von unternehmer-netzwerke.de.":"Bedingungen für die geschäftliche Nutzung der B2B-Matching-Partnerportale."} updated={cityPackages?"7. Dezember 2026":current?"19. November 2026":"5. November 2026"}>
    <LegalSection title="Anbieter und Vertragspartner">
      <p>Anbieter ist die Media Online Innovations Group, Inhaber Martin Kelm, Im Weidenblech 25, 51371 Leverkusen. Das Angebot richtet sich ausschließlich an Unternehmen, die in Ausübung ihrer gewerblichen oder selbständigen beruflichen Tätigkeit handeln (§ 14 BGB). Wer für ein Unternehmen bucht, muss dazu berechtigt sein. Eine Privatnutzung ist nicht vorgesehen. Individuelle Vereinbarungen gehen diesen Bedingungen vor.</p>
    </LegalSection>
    {cityPackages && <LegalSection title="Direkte Registrierung und mehrere Stadtnetzwerke">
      <p>In den eigenen Stadtnetzwerken erfolgt die Registrierung direkt. Erst nach E-Mail-Bestätigung und verbindlicher Buchung wird der gebuchte Zugang aktiviert. Vereins- und geschlossene Netzwerke erfordern eine entsprechende Einladung und sind nicht Bestandteil eines Stadtnetzwerk-Pakets.</p>
      <p>Bei einem bis neun Stadtnetzwerken beträgt der Mindestgesamtbeitrag 9,90 € netto pro ausgewähltem Stadtnetzwerk und Monat. Ab zehn ausgewählten Städten beträgt der Mindestgesamtbeitrag 99 € netto monatlich und umfasst den Zugang zu allen eigenen Stadtnetzwerken. Ein freiwillig höherer Gesamtbeitrag bleibt möglich. Es gelten zwölf Monate Laufzeit und Abrechnung im Voraus zuzüglich gesetzlicher Umsatzsteuer. Stadtauswahl, Geltungsbereich und Gesamtpreis werden vor der Buchung bestätigt und gespeichert.</p>
      <p>Die Unternehmensdarstellung wird in die gebuchten Stadtnetzwerke übernommen. Private Nachrichten und Anfragen bleiben im jeweiligen Netzwerk. Freiwillige Mehrbeiträge unterstützen die Reichweite und Mitgliedergewinnung der gebuchten Stadtnetzwerke; ein bestimmter Erfolg wird nicht zugesagt. Bereits bestehende Verträge, Mitgliedschaften und zugesagte Konditionen bleiben unverändert.</p>
    </LegalSection>}
    <LegalSection title="Zugang zum Netzwerk">
      <p>Der Zugang erfolgt je nach Netzwerk über eine Einladung, einen teilbaren Registrierungslink oder eine geprüfte Teilnahmeanfrage. Ein Antrag und die Bestätigung der E-Mail-Adresse sind noch keine kostenpflichtige Buchung. Vor der Freigabe eines Antrags bleiben die Netzwerkfunktionen gesperrt. Besucherzugänge berechtigen nur zur Ansicht. Die Darstellung eines Netzwerks bedeutet nicht, dass der namensgebende Verein Betreiber oder Vertragspartner ist.</p>
    </LegalSection>
    <LegalSection title="Buchung und Rechnung">
      <p>Beim Selbstzahlermodell bucht das Unternehmen die Netzwerknutzung verbindlich zu den vor Abschluss ausgewiesenen Konditionen. Angezeigt werden eine etwaige kostenlose Anfangsphase, Leistungszeitraum, Monats- und Gesamtpreis, Umsatzsteuer und Zahlungsbedingungen. Bei zentraler Finanzierung rechnet der Anbieter mit dem Netzwerk ab; dem Mitglied wird für die so finanzierte Nutzung nichts berechnet. Initiatoren zahlen für ihren Verwaltungszugang keinen Mitgliedsbeitrag.</p>
      <p>Rechnungen werden an die vereinbarte Rechnungsadresse per E-Mail übermittelt, für die elektronische Rechnungsstellung im strukturierten ZUGFeRD-Format. Bei einer vereinbarten kostenlosen Anfangsphase ist der reguläre Versand 15 Kalendertage vor deren letztem Tag vorgesehen. Bei späterer Buchung erfolgt er nach Buchung. Das reguläre Zahlungsziel beträgt 14 Kalendertage ab Rechnungsdatum. Abweichend vereinbarte Versandtermine bleiben unberührt. Es erfolgt keine automatische Abbuchung.</p>
    </LegalSection>
    <LegalSection title="Laufzeit">
      <p>Maßgeblich ist die bei Vertragsschluss vereinbarte Laufzeit. Die Mitgliedschaft endet mit Ablauf dieses Zeitraums. Eine weitere Laufzeit erfordert eine neue Vereinbarung. Für eine vollständig kostenlose Startmitgliedschaft wird keine Rechnung erstellt. Das Recht zur außerordentlichen Kündigung bleibt unberührt.</p>
    </LegalSection>
    {current && <LegalSection title="Beitrag in den eigenen Stadtnetzwerken">
      <p>Für neue Mitgliedschaften in den eigenen Stadtnetzwerken gilt standardmäßig ein Mindestbeitrag von 9,90 € netto pro Monat bei zwölf Monaten Laufzeit. Das Unternehmen kann freiwillig einen höheren Monatsbeitrag wählen. Der gewählte Monatsbeitrag und der Gesamtbetrag einschließlich Umsatzsteuer werden vor der verbindlichen Buchung angezeigt und mit der Buchung gespeichert. Die Abrechnung erfolgt für den vereinbarten Zeitraum im Voraus. Eine Auswahl auf der Landingpage allein ist noch kein Vertragsschluss und keine Zahlungsaufforderung.</p>
      <p>Der Funktionsumfang richtet sich nach den im jeweiligen Netzwerk aktivierten Funktionen und ist nicht von einem freiwilligen Mehrbeitrag abhängig. Mehrbeiträge unterstützen die Reichweite und Mitgliedergewinnung genau dieses Stadtnetzwerks, etwa durch B2B-Kampagnen. Bei höherem verfügbarem Budget kann das Netzwerk stärker beworben werden. Daraus entsteht kein Anspruch auf eine bestimmte Mitgliederzahl, Werbeleistung pro Unternehmen, bevorzugte persönliche Platzierung, Kontakte, Umsatz oder Aufträge.</p>
      <p>Eine kostenlose Startaktion gilt nur, wenn sie vor der Buchung ausdrücklich ausgewiesen und bestätigt wird. Ohne eine solche Zusage werden keine kostenlosen Monate gewährt. Bereits geschlossene Verträge und zuvor ausdrücklich zugesagte Konditionen werden durch diese Neuregelung nicht rückwirkend geändert. Der Anbieter kann Konditionen für künftige Buchungen ändern; verbindlich ist das bei Vertragsschluss bestätigte Angebot. Eigene White-Label-Portale sowie eigenständige Vereins-, Sport- und Partnernetzwerke haben gesonderte Konditionen.</p>
    </LegalSection>}
    <LegalSection title="Verantwortung für den Account">
      <p>Nutzer schützen ihre persönlichen Zugangsdaten, geben Passwörter und Sicherheitscodes nicht weiter und melden einen vermuteten Missbrauch unverzüglich an service@b2b-matching.de. Unternehmen halten ihre Kontakt- und Rechnungsangaben aktuell und stellen sicher, dass nur befugte Personen in ihrem Namen handeln. Eine verschuldensunabhängige Haftung für fremden Missbrauch entsteht dadurch nicht.</p>
    </LegalSection>
    <LegalSection title="Inhalte und Sichtbarkeit">
      <p>Profile, Mitteilungen, Termine und Dokumente sind grundsätzlich nur für die jeweils berechtigten Nutzer des Netzwerks bestimmt. Wo eine öffentliche Homepage angebunden ist, können Mitglieder ausgewählte Profilangaben gesondert freigeben. Veranstaltungen und Rückblicke benötigen eine eigene Freigabe. Eine interne Veröffentlichung allein macht Inhalte nicht öffentlich.</p>
      <p>Wer Texte, Bilder, Logos oder Daten Dritter einstellt, muss dazu berechtigt sein. Das gilt gesondert für die Veröffentlichung im Internet. Der Anbieter darf Inhalte im für die gewählte Funktion und Sichtbarkeit erforderlichen Umfang speichern und anzeigen. KI-Entwürfe sind vor der Veröffentlichung auf Richtigkeit und Rechte Dritter zu prüfen. Untersagt sind insbesondere Spam, unbefugtes Auslesen von Mitgliederdaten und die Umgehung von Zugriffsbeschränkungen.</p>
    </LegalSection>
    <LegalSection title="Leistung, Sperrung und Vertragsende">
      <p>Der Anbieter stellt die vereinbarten Netzwerkfunktionen bereit, schuldet aber keinen bestimmten Vermittlungserfolg und wird nicht Partei von Geschäften der Mitglieder untereinander. Wartung und Sicherheitsmaßnahmen können die Verfügbarkeit vorübergehend einschränken. Bei Zahlungsverzug, erheblichem Missbrauch oder einer konkreten Sicherheitsgefahr kann der Anbieter den betroffenen Zugang im erforderlichen Umfang sperren. Nach Wegfall des Grundes wird eine vorläufige Sperre aufgehoben.</p>
      <p>Endet eine Netzwerkmitgliedschaft, endet der zugehörige Zugriff. Andere Mitgliedschaften desselben Kontos bleiben davon unberührt. Gesetzliche Aufbewahrungspflichten, insbesondere für Rechnungen, bestehen unabhängig vom Portalzugriff.</p>
    </LegalSection>
    <LegalSection title="Haftung und Schlussbestimmungen">
      <p>Der Anbieter haftet unbeschränkt bei Vorsatz, grober Fahrlässigkeit, Verletzung von Leben, Körper oder Gesundheit sowie nach zwingendem Recht. Bei leicht fahrlässiger Verletzung wesentlicher Vertragspflichten ist die Haftung auf den vorhersehbaren, vertragstypischen Schaden begrenzt. Es gilt deutsches Recht. Für Kaufleute ist, soweit zulässig, Leverkusen Gerichtsstand.</p>
    </LegalSection>
  </LegalPage>;
}

