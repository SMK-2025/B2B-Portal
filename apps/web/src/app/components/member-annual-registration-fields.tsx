"use client";
import "./sepa-payment.css";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { portalRequest } from "../lib/portal-api";
import { LaunchPromotionNotice, type LaunchPromotion } from "./launch-promotion-notice";
import { MemberContributionField } from "./member-contribution-field";
import { type ContributionOffer } from "../lib/member-contribution";
import {CityNetworkSelection,type CityChoice} from "./city-network-selection";
import { type CalendarSepaPlan, calendarDateLabel, calendarLastDay } from "../lib/calendar-sepa";
type Quote = {
  monthlySepa?:{available:boolean;version:string;months:number;calendar?:CalendarSepaPlan};
  networkSlug?:string;
  cityNetworks?:CityChoice[];
  cityPackage?:{selectedSlugs:string[];nationwide:boolean;minimumMonthlyNetCents:number;networkNames:string[]};
  contribution?: ContributionOffer;
  launchPromotion?: LaunchPromotion | null;
  networkName: string;
  monthlyNetCents: number;
  annualNetCents: number;
  vatCents: number;
  grossCents: number;
  initiator: boolean;
  memberPaymentModel?: "individual" | "network";
  months?: number;
  billing?: {
    version: string;
    freeUntil: string | null;
    paidFrom: string | null;
    paidThrough: string | null;
    autoRenew: boolean;
    renewalMonths: number;
    automaticInvoices: boolean;
  } | null;
};
const money = (n: number) =>
  (n / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
export function MemberAnnualRegistrationFields({
  invite,
  loading,
  summaryOnly = false,
  onContinue,
  priceOnly = false,
  hidePrice = false,
  compact = false,
  onPaymentModel,
  onFreeStart,
}: {
  invite: string;
  loading: boolean;
  summaryOnly?: boolean;
  onContinue?: () => void;
  priceOnly?: boolean;
  hidePrice?: boolean;
  compact?: boolean;
  onPaymentModel?: (model: "individual" | "network") => void;
  onFreeStart?: (free:boolean)=>void;
}) {
  const [baseQuote, setQuote] = useState<Quote | null>(null),
    [error, setError] = useState("");
  const [selectedCities,setSelectedCities]=useState<string[]>([]);
  const [selectionLoading,setSelectionLoading]=useState(false);
  const [paymentPlan,setPaymentPlan]=useState("annual_invoice");
  const quoteSequence=useRef(0);
  const selectedCents = baseQuote?.contribution?.minimumMonthlyNetCents??null;
  const calendar=baseQuote?.monthlySepa?.calendar;
  const monthly=!!baseQuote?.monthlySepa?.available && !!calendar && paymentPlan==="sepa_monthly" && !summaryOnly && !priceOnly;
  const monthlyVat=baseQuote?Math.round(baseQuote.monthlyNetCents*19/100):0;
  const monthlyGross=(baseQuote?.monthlyNetCents || 0)+monthlyVat;
  const quote = baseQuote && monthly && calendar ? {...baseQuote,annualNetCents:calendar.netCents,vatCents:calendar.vatCents,grossCents:calendar.grossCents}:baseQuote;
  function load(cities?:string[],amount?:number) {
    const sequence=++quoteSequence.current;
    setError("");
    if(!cities) setQuote(null);
    portalRequest<Quote>("/networks/invitations/quote", { body: { invite,...(cities?{cityNetworkSlugs:cities,selectedMonthlyNetCents:amount}:{}) } })
      .then((value) => {
        if(sequence!==quoteSequence.current)return;
        setQuote(value);
        if(!cities)setPaymentPlan(value.monthlySepa?.available?"sepa_monthly":"annual_invoice");
        setSelectedCities(value.cityPackage?.selectedSlugs || (value.networkSlug?[value.networkSlug]:[]));
        onPaymentModel?.(value.memberPaymentModel || "individual");
        onFreeStart?.(!!value.launchPromotion && (value.launchPromotion.available ?? ((value.launchPromotion.remaining || 0)>0 || !!value.launchPromotion.reserved)));
      })
      .catch((e) => {if(sequence===quoteSequence.current){setError(e.message);setQuote(null);}})
      .finally(()=>{if(sequence===quoteSequence.current)setSelectionLoading(false);});
  }
  useEffect(()=>load(), [invite]);
  function chooseCities(cities:string[]) {

    setSelectionLoading(true);
    load(cities);
  }
  if (!quote)
    return (
      <div className="full">
        <p role="status">{error || "Einladung wird geprüft …"}</p>
        {error && (
          <button type="button" onClick={()=>load()}>
            Einladung erneut prüfen
          </button>
        )}
      </div>
    );
  const promotional=!!quote.launchPromotion && (quote.launchPromotion.available ?? ((quote.launchPromotion.remaining || 0)>0 || !!quote.launchPromotion.reserved));
  if (quote.initiator)
    return (
      <div>
        <p>
          Initiatoren verwalten das Partnernetzwerk kostenlos. Bitte melden Sie
          sich mit Ihrem persönlichen Zugang an oder erstellen Sie ihn jetzt.
        </p>
        {onContinue && (
          <button type="button" className="primary wide" onClick={onContinue}>
            Weiter zum Zugang
          </button>
        )}
      </div>
    );
  if (quote.memberPaymentModel === "network") {
    if (priceOnly)
      return (
        <div>
          <h2>Dein Unternehmen im Netzwerk</h2>
          <p>
            Lerne andere Partner kennen, präsentiere dein Unternehmen und komme
            direkt ins Gespräch.
          </p>
        </div>
      );
    if (summaryOnly)
      return (
        <div className="full">
          <p>
            Deine persönliche Einladung ins Business-Netzwerk im Umfeld von {quote.networkName}. Erstelle deinen
            Zugang und werde Teil unseres Business-Netzwerks.
          </p>
          {onContinue && (
            <button type="button" className="primary wide" onClick={onContinue}>
              Weiter · Zugang erstellen
            </button>
          )}
        </div>
      );
    return (
      <>
        <label className="full memberAnnualConsent">
          <input type="checkbox" name="termsAccepted" required />
          <span>
            Ich akzeptiere die{" "}
            <Link href="/agb" target="_blank">
              Nutzungsbedingungen
            </Link>
            .
          </span>
        </label>
        <button className="primary full" disabled={loading}>
          {loading ? "Zugang wird eingerichtet …" : "Registrierung abschließen"}
        </button>
      </>
    );
  }
  if(promotional && quote.launchPromotion) {
    const months=quote.launchPromotion.freeMonths;
    if(priceOnly) return <div><h2>Dein Startvorteil: {months} Monate kostenlos</h2><p>Als eines der ersten {quote.launchPromotion.limit} Mitglieder kannst du Unternehmen entdecken, Partner finden und neue Kontakte knüpfen.</p></div>;
    if(summaryOnly) return <><LaunchPromotionNotice promotion={quote.launchPromotion} monthlyNetCents={quote.monthlyNetCents}/>{onContinue && <button type="button" className="primary full" onClick={onContinue}>Weiter · Zugang erstellen</button>}</>;
    return <>
      {(!hidePrice||compact) && <LaunchPromotionNotice promotion={quote.launchPromotion} monthlyNetCents={quote.monthlyNetCents}/>}
      <input type="hidden" name="launchPromotionAccepted" value={quote.launchPromotion.version}/>
      <input type="hidden" name="acceptedBillingVersion" value={quote.billing?.version || ""}/>
      <input type="hidden" name="acceptedMonthlyNetCents" value={quote.monthlyNetCents}/>
      {quote.contribution && <input type="hidden" name="acceptedContributionVersion" value={quote.contribution.version} />}
      <label className="full memberAnnualConsent"><input type="checkbox" name="authorityConfirmed" required/><span>Ich bin berechtigt, mein Unternehmen im Netzwerk anzumelden.</span></label>
      <label className="full memberAnnualConsent"><input type="checkbox" name="termsAccepted" required/><span>Ich akzeptiere die <Link href="/agb" target="_blank">AGB</Link> für meine kostenlose Mitgliedschaft von {months} Monaten.</span></label>
      <button className="primary full" disabled={loading}>{loading ? "Mitgliedschaft wird eingerichtet …" : "Kostenlose Mitgliedschaft starten"}</button>
    </>;
  }
  if (summaryOnly)
    return (
      <div className="full registrationPriceStep">
        <LaunchPromotionNotice promotion={quote.launchPromotion} monthlyNetCents={quote.monthlyNetCents}/>
        {quote.billing?.freeUntil && (
          <p>
            <strong>
              Kostenlos bis{" "}
              {new Date(
                quote.billing.freeUntil + "T12:00:00Z",
              ).toLocaleDateString("de-DE")}
              .
            </strong>{" "}
            Danach gilt der unten angegebene Gesamtpreis für {quote.months}{" "}
            Monate
            {quote.billing.paidThrough &&
              ` bis ${new Date(quote.billing.paidThrough + "T12:00:00Z").toLocaleDateString("de-DE")}`}
            .
          </p>
        )}
        <p className="registrationPortalPurpose">
          Dein Zugang zum unabhängigen Business- und Partnerportal im Umfeld von{" "}
          {quote.networkName}.
        </p>
        <dl className="registrationPriceList">
          <div>
            <dt>Portalnutzung · alle Funktionen</dt>
            <dd>{money(quote.monthlyNetCents)} netto / Monat</dd>
          </div>
          <div>
            <dt>{quote.months || 12} Monate netto</dt>
            <dd>{money(quote.annualNetCents)}</dd>
          </div>
          <div>
            <dt>19 % MwSt.</dt>
            <dd>{money(quote.vatCents)}</dd>
          </div>
          <div className="registrationPriceTotal">
            <dt>Gesamtbetrag</dt>
            <dd>{money(quote.grossCents)}</dd>
          </div>
        </dl>
        <p className="registrationPriceTerms">
          Separate Rechnung · keine Online-Abbuchung
        </p>
        {quote.monthlySepa?.available&&<p>Die oben angezeigten Beträge gelten für Rechnungszahlung im Voraus. Alternativ können Sie beim verbindlichen Abschluss monatliche SEPA-Zahlung wählen und die Monatsraten gesondert bestätigen.</p>}
        {onContinue && (
          <form
            className="formGrid"
            onSubmit={(event) => {
              event.preventDefault();
              onContinue();
            }}
          >
            <label className="full legalConsent">
              <input type="checkbox" required name="priceUnderstood" />
              <span>
                {quote.contribution ? "Ich habe den festen Beitrag verstanden. Die verbindliche Buchung bestätige ich im nächsten Schritt." : "Ich bestätige die Preisangaben verbindlich und möchte am Online-Netzwerken teilnehmen."}
              </span>
            </label>
            <small className="full">
              Bereitgestellt von der Media Online Innovations Group. Die
              Jahresbuchung schließt du nach der E-Mail-Bestätigung mit deinen
              Rechnungsdaten ab.
            </small>
            <button className="primary full" type="submit">
              Weiter · Zugang erstellen
            </button>
          </form>
        )}
      </div>
    );
  const fullPrice = (
    <div className="full pricingClarity">
      {quote.cityNetworks && !priceOnly && quote.networkSlug && <CityNetworkSelection networks={quote.cityNetworks} selected={selectedCities} primary={quote.networkSlug} onChange={chooseCities} disabled={selectionLoading}/>}
      {quote.cityPackage && <p><strong>{quote.cityPackage.nationwide?"Bundesweiter Zugang zu allen Stadtnetzwerken":`Gebuchte Stadtnetzwerke: ${quote.cityPackage.networkNames.join(", ")}`}</strong></p>}
      {quote.contribution && !priceOnly && <MemberContributionField minimum={quote.contribution.minimumMonthlyNetCents} monthlySepa={quote.monthlySepa?.available} />}
      <LaunchPromotionNotice promotion={quote.launchPromotion} monthlyNetCents={quote.monthlyNetCents}/>
      <h2>Ihre Mitgliedschaft im Unternehmernetzwerk</h2>
      <p>Alle im gebuchten Netzwerk verfügbaren Funktionen für Ihren persönlichen Mitgliederzugang. Anbieter und Vertragspartner: Media Online Innovations Group.</p>
      <p>
        <b>
          {money(quote.monthlyNetCents)} netto pro Monat × {quote.months || 12}{" "}
          Monate
        </b>
      </p>
      <p>
        Jahresbeitrag netto: {money(quote.annualNetCents)}
        <br />
        19 % MwSt.: {money(quote.vatCents)}
        <br />
        <strong>Gesamtbetrag im Voraus: {money(quote.grossCents)}</strong>
      </p>
      <p>
        {quote.billing ? (
          <>
            Sofortiger Zugang.
            {quote.billing.freeUntil && (
              <>
                {" "}
                Kostenlos bis{" "}
                {new Date(
                  quote.billing.freeUntil + "T12:00:00Z",
                ).toLocaleDateString("de-DE")}
                .
              </>
            )}{" "}
            {quote.billing.paidFrom && quote.billing.paidThrough && (
              <>
                Kostenpflichtiger Zeitraum:{" "}
                {new Date(
                  quote.billing.paidFrom + "T12:00:00Z",
                ).toLocaleDateString("de-DE")}{" "}
                bis{" "}
                {new Date(
                  quote.billing.paidThrough + "T12:00:00Z",
                ).toLocaleDateString("de-DE")}
                .
              </>
            )}{" "}
            {quote.billing.freeUntil
              ? "Die Rechnung wird 15 Tage vor Ende der kostenlosen Nutzung versendet, zahlbar innerhalb von 14 Tagen. Bei späterer Anmeldung erfolgt der Versand nach der Buchung."
              : "Die Rechnung folgt nach der Buchung mit 14 Tagen Zahlungsziel."}
          </>
        ) : (
          <>
            Zwölf Monate ab Buchung, sofortiger Zugang. Die Rechnung erhältst du
            separat. Keine Online-Abbuchung.
          </>
        )}
      </p>
    </div>
  );
  const monthlyPrice=<section className="full registrationCompactPrice" aria-label="Verbindliche monatliche Preisübersicht">
    <p><strong>{quote.cityPackage?.nationwide?"Alle Stadtnetzwerke – bundesweit":quote.cityPackage?`${quote.cityPackage.selectedSlugs.length} Stadtnetzwerk${quote.cityPackage.selectedSlugs.length===1?"":"e"}`:quote.networkName}</strong></p>
    {quote.cityPackage&&!quote.cityPackage.nationwide&&<p>{quote.cityPackage.networkNames.join(", ")}</p>}
    <dl><div><dt>Je vollem Monat netto</dt><dd>{money(quote.monthlyNetCents)}</dd></div><div><dt>Je vollem Monat inklusive MwSt.</dt><dd>{money(monthlyGross)}</dd></div><div><dt>Erster gemeinsamer Einzug</dt><dd>{money(calendar?.collections[0]?.grossCents||0)}</dd></div><div><dt>Gesamtbetrag · zwölf Monate Laufzeit</dt><dd>{money(quote.grossCents)}</dd></div></dl>
    {calendar&&<><p>Leistungszeitraum: {calendarDateLabel(calendar.startsOn)} bis {calendarLastDay(calendar.endsBefore)}. Erster und letzter Kalendermonat werden tagesgenau berechnet.</p><details><summary>Rechnungs- und Einzugsplan ansehen</summary><ul>{calendar.collections.map(collection=><li key={collection.key}>{collection.periodKeys.map(key=>{const period=calendar.periods.find(p=>p.key===key)!;return `${calendarDateLabel(period.from)}–${calendarLastDay(period.until)}`;}).join(" und ")}: {money(collection.grossCents)} inklusive MwSt. · Einzugsauftrag frühestens {calendarDateLabel(collection.collectOn)}</li>)}</ul></details></>}
    {quote.cityNetworks&&quote.networkSlug&&<details><summary>Stadtauswahl ändern</summary><CityNetworkSelection networks={quote.cityNetworks} selected={selectedCities} primary={quote.networkSlug} onChange={chooseCities} disabled={loading||selectionLoading}/></details>}
    <p className="wizardNotice">Zwölf Monate Vertragslaufzeit, keine monatliche Kündigung und keine automatische Verlängerung. Beim Einstieg während eines Monats werden der anteilige erste Monat und der folgende volle Monat zusammen eingezogen. Danach erteilen wir den Einzugsauftrag am letzten Freitag des Monats für den Folgemonat. Die erste Einreichung erfolgt frühestens zwei Kalendertage nach Rechnungsversand und Mandatserteilung. Bankbearbeitung und Feiertage können die Kontobelastung verschieben. Das Mandat ist innerhalb von 24 Stunden abzuschließen. Verfügbar für Rechnungsadressen in Deutschland.</p>
    <p className="wizardNotice">Sie erhalten unsere eigenen Monatsrechnungen als ZUGFeRD-PDF per E-Mail und im Portal, gegebenenfalls bis zu 13 Belege. Keine zusätzliche Jahresrechnung. Bankdaten und Mandat werden ausschließlich bei Stripe erfasst. Eine Rückkehr von Stripe bestätigt noch keinen Zahlungseingang.</p>
  </section>;
  const price=monthly?monthlyPrice:compact?<section className="full registrationCompactPrice" aria-label="Verbindliche Preisübersicht">
    <p><strong>{quote.cityPackage?.nationwide?"Alle Stadtnetzwerke – bundesweit":quote.cityPackage?`${quote.cityPackage.selectedSlugs.length} Stadtnetzwerk${quote.cityPackage.selectedSlugs.length===1?"":"e"}`:quote.networkName}</strong></p>
    <dl><div><dt>Monatlich netto</dt><dd>{money(quote.monthlyNetCents)}</dd></div><div><dt>{quote.months||12} Monate netto</dt><dd>{money(quote.annualNetCents)}</dd></div><div><dt>19 % Umsatzsteuer</dt><dd>{money(quote.vatCents)}</dd></div><div><dt>Gesamtbetrag im Voraus</dt><dd>{money(quote.grossCents)}</dd></div></dl>
    {quote.billing?.paidFrom&&quote.billing.paidThrough&&<p className="wizardNotice">Kostenpflichtiger Zeitraum: {new Date(quote.billing.paidFrom+"T12:00:00Z").toLocaleDateString("de-DE")} bis {new Date(quote.billing.paidThrough+"T12:00:00Z").toLocaleDateString("de-DE")}.</p>}
    {quote.cityNetworks&&quote.networkSlug&&<details><summary>Stadtauswahl ändern</summary><CityNetworkSelection networks={quote.cityNetworks} selected={selectedCities} primary={quote.networkSlug} onChange={chooseCities} disabled={loading||selectionLoading}/></details>}
    <p className="wizardNotice">{quote.billing?.freeUntil?`Kostenlos bis ${new Date(quote.billing.freeUntil+"T12:00:00Z").toLocaleDateString("de-DE")}. `:""}Abrechnung im Voraus. Keine automatische Abbuchung. Die Buchung erfolgt erst mit dem letzten Button.</p>
  </section>:fullPrice;
  if(priceOnly&&quote.monthlySepa?.available)return <div><h2>Ihre Mitgliedschaft in {quote.networkName}</h2><p>{money(quote.monthlyNetCents)} netto pro Monat bei zwölf Monaten Laufzeit. Wählen Sie beim Abschluss monatliche SEPA-Zahlung oder den gesamten Laufzeitbeitrag im Voraus. Die verbindliche Gesamtsumme bestätigen Sie im Buchungsformular.</p></div>;
  if (priceOnly && quote.contribution) return <div><h2>Ihr Beitrag für {quote.networkName}</h2><p>{money(quote.contribution.minimumMonthlyNetCents)} netto pro Monat für zwölf Monate. Der Beitrag richtet sich ausschließlich nach Ihrer Stadtauswahl. Alle Mitglieder erhalten dieselben Funktionen.</p></div>;
  if (priceOnly) return price;
  return (
    <>
      {quote.monthlySepa?.available && <fieldset className="full sepaPaymentChoice"><legend>Zahlungsart</legend>
        <label><input type="radio" name="paymentPlan" value="sepa_monthly" checked={monthly} onChange={()=>setPaymentPlan("sepa_monthly")} disabled={loading||selectionLoading}/> Monatlich per SEPA-Lastschrift</label>
        <label><input type="radio" name="paymentPlan" value="annual_invoice" checked={!monthly} onChange={()=>setPaymentPlan("annual_invoice")} disabled={loading||selectionLoading}/> Gesamter Laufzeitbeitrag per Rechnung im Voraus</label>
      </fieldset>}
      {(compact || !hidePrice || quote.contribution) && price}
      {monthly && calendar && <><input type="hidden" name="acceptedSepaVersion" value={quote.monthlySepa!.version}/><input type="hidden" name="acceptedSepaMonthlyGrossCents" value={monthlyGross}/><input type="hidden" name="acceptedSepaCalendarStart" value={calendar.startsOn}/><input type="hidden" name="acceptedSepaGrossCents" value={calendar.grossCents}/>
        {!compact&&hidePrice&&!quote.contribution&&monthlyPrice}
        <label className="full memberAnnualConsent"><input key={`${calendar.startsOn}:${calendar.grossCents}:${selectedCities.join(",")}`} type="checkbox" name="monthlyPaymentAccepted" required/><span>Ich bestätige den dargestellten Kalender- und Einzugsplan über insgesamt {money(calendar.grossCents)} inklusive Umsatzsteuer für zwölf Monate. Je vollem Kalendermonat fallen {money(monthlyGross)} inklusive Umsatzsteuer an. Den Einstieg und den folgenden vollen Monat zahle ich gegebenenfalls gemeinsam im Voraus. Das SEPA-Mandat erteile ich anschließend gesondert bei Stripe.</span></label></>}
      {quote.cityNetworks && <input type="hidden" name="cityNetworkSlugs" value={JSON.stringify(selectedCities)} />}
      {quote.contribution && <input type="hidden" name="acceptedContributionVersion" value={quote.contribution.version} />}
      {promotional && quote.launchPromotion &&
        <input type="hidden" name="launchPromotionAccepted" value={quote.launchPromotion.version}/>}
      {(monthly || quote.billing?.automaticInvoices) && (
        <label className="full memberAnnualConsent">
          <input type="checkbox" name="pdfInvoiceAccepted" required />
          <span>
            Ich stimme zu, Rechnungen als PDF per E-Mail an meine angegebene
            Rechnungsadresse zu erhalten.
          </span>
        </label>
      )}
      {quote.billing && (
        <input
          type="hidden"
          name="acceptedBillingVersion"
          value={quote.billing.version}
        />
      )}
      <input
        type="hidden"
        name="acceptedMonthlyNetCents"
        value={selectionLoading || (quote.contribution && selectedCents===null) ? "" : quote.monthlyNetCents}
      />
      <h2 className="full">Rechnungsdaten</h2>
      <label className="full">
        Ansprechpartner für die Rechnung
        <input
          name="invoiceContact"
          required
          maxLength={160}
          autoComplete="name"
        />
      </label>
      <label className="full">
        Rechnungs-E-Mail
        <input
          name="invoiceEmail"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
        />
      </label>
      <label className="full">
        Straße und Hausnummer
        <input
          name="invoiceStreet"
          required
          maxLength={200}
          autoComplete="street-address"
        />
      </label>
      <label>
        Postleitzahl
        <input
          name="invoicePostalCode"
          required
          maxLength={20}
          autoComplete="postal-code"
        />
      </label>
      <label>
        Ort
        <input
          name="invoiceCity"
          required
          maxLength={120}
          autoComplete="address-level2"
        />
      </label>
      <label className="full">
        Land
        <input
          name="invoiceCountry"
          required
          defaultValue="Deutschland"
          maxLength={100}
          autoComplete="country-name"
        />
      </label>
      <label className="full">
        USt-IdNr. (falls vorhanden)
        <input name="invoiceVatId" maxLength={50} />
      </label>
      <label className="full">
        Bestell- oder Rechnungsreferenz (optional)
        <input name="purchaseOrderReference" maxLength={120} />
      </label>
      <label className="full memberAnnualConsent">
        <input type="checkbox" name="authorityConfirmed" required />
        <span>
          Ich handle als Unternehmer und bin berechtigt, diese
          Jahresmitgliedschaft für das angegebene Unternehmen zu buchen.
        </span>
      </label>
      <label className="full memberAnnualConsent">
        <input key={paymentPlan} type="checkbox" name="termsAccepted" required />
        <span>
          Ich akzeptiere die{" "}
          <Link href={(monthly?"/agb/stand-2026-12-09-sepa-kalender":"/agb") as never} target="_blank">
            Vertragsbedingungen
          </Link>{" "}
          sowie {promotional ? `die kostenlose Anfangsphase von ${quote.launchPromotion!.freeMonths} Monaten und die anschließende kostenpflichtige Laufzeit von zwölf Monaten` : `die oben dargestellte Laufzeit von ${quote.months || 12} Monaten`}{" "}
          und die ausdrücklich bestätigten Abrechnungsbedingungen.
        </span>
      </label>
      <label className="full memberAnnualConsent">
        <input key={`${paymentPlan}:${quote.monthlyNetCents}:${quote.contribution?.version||""}:${selectedCities.join(",")}`} type="checkbox" name="paymentObligationAccepted" required />
        <span>
          {promotional ? `Ich starte für ${quote.launchPromotion!.freeMonths} Monate kostenlos. Wenn ich die automatische Verlängerung nicht fristgerecht ausschalte, buche ich anschließend für insgesamt` : "Ich buche verbindlich für insgesamt"} {money(quote.grossCents)}{" "}
          inklusive 19 % MwSt. für {quote.months || 12} Monate.{" "}
          {promotional ? "Während der kostenlosen Anfangsphase fällt keine Rechnung an." : quote.billing?.freeUntil
            ? "Bis zum angegebenen Ende der kostenlosen Nutzung fallen keine Nutzungsgebühren an. Die Rechnung betrifft ausschließlich den vereinbarten kostenpflichtigen Zeitraum."
            : "Die Zahlungspflicht besteht auch bei sofortiger Freischaltung."}
        </span>
      </label>
      <button className="primary full" disabled={loading || selectionLoading || (!!quote.contribution && selectedCents === null)}>
        {loading
          ? "Jahresmitgliedschaft wird angelegt …"
          : promotional ? "Kostenlos starten · kostenpflichtige Verlängerung bestätigen" : "Zahlungspflichtige Jahresmitgliedschaft buchen"}
      </button>
    </>
  );
}
