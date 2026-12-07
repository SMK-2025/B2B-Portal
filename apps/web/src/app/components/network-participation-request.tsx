"use client";
import { NetworkText } from "./network-text-editor";
import { cityNetwork } from "../lib/city-networks";
import { readContributionSelection, saveContributionSelection, selectedContributionText } from "../lib/contribution-selection";
import {MemberContributionField} from "./member-contribution-field";
import {contributionTotals,parseMonthlyContribution,type ContributionOffer} from "../lib/member-contribution";
import { useEffect, useState, useRef, type FormEvent, type ChangeEvent } from "react";
import {CityNetworkSelection,citySelectionMinimum,type CityChoice} from "./city-network-selection";
import Link from "next/link";
import { portalRequest } from "../lib/portal-api";
import { authorizedMailingToken } from "../lib/mailing-token";
import "./network-participation-request.css";
import { LaunchPromotionNotice, type LaunchPromotion } from "./launch-promotion-notice";
type Offer = {
  cityNetworks?:CityChoice[];
  cityPackage?:{selectedSlugs:string[];nationwide:boolean;minimumMonthlyNetCents:number;networkNames:string[]};
  contribution?:ContributionOffer;
  launchPromotion?: LaunchPromotion | null;
  version: string;
  monthlyNetCents: number;
  annualNetCents: number;
  vatCents: number;
  grossCents: number;
  months: number;
  vatPercent: number;
  centrallyFunded: boolean;
  billing: null | {
    freeUntil?: string;
    paidFrom?: string;
    paidThrough?: string;
    autoRenew?: boolean;
    renewalMonths?: number;
  };
  schedule: null | { invoiceDate: string; paymentDueDate: string };
  renewalDeadline: string | null;
};
const money = (cents: number) =>
  new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(
    cents / 100,
  );
const date = (value?: string) =>
  value ? value.split("-").reverse().join(".") : "–";
export function NetworkParticipationRequest({ network }: { network: string }) {
  const local = Boolean(cityNetwork(network));
  const city = cityNetwork(network)?.city || "";
  const [selectedCities,setSelectedCities]=useState<string[]>([network]);
  const [onboardingInvite,setOnboardingInvite]=useState("");
  const quoteSequence=useRef(0);
  const [step, setStep] = useState(1),
    [busy, setBusy] = useState(false),
    [sent, setSent] = useState(false),
    [error, setError] = useState("");
  const [baseOffer, setOffer] = useState<Offer | null>(null),
    [loading, setLoading] = useState(false);
  const [contribution,setContribution]=useState("9,90");
  const [hasSelectedContribution,setHasSelectedContribution]=useState(false);
  const selectedCents=parseMonthlyContribution(contribution,baseOffer?.contribution?.minimumMonthlyNetCents||990);
  const offer=contributionTotals(baseOffer,selectedCents);
  const contributionUnavailable=hasSelectedContribution && !!baseOffer && !baseOffer.contribution;
  useEffect(() => {
    if (!local) return;
    const cents = readContributionSelection(network);
    if (cents !== null) {
      setContribution(selectedContributionText(cents));
      setHasSelectedContribution(true);
    }
    void loadOffer([network]);
  }, [network]);
  const [fields, setFields] = useState({
    firstName: "",
    lastName: "",
    company: "",
    affiliation: "",
    email: "",
    password: "",
  });
  const [accurate, setAccurate] = useState(false);
  const [consents, setConsents] = useState({
    costsAccepted: false,
    termsAccepted: false,
    privacyAcknowledged: false,
  });
  async function loadOffer(cities=selectedCities) {
    const sequence=++quoteSequence.current;
    setLoading(true);
    setError("");
    setConsents({
      costsAccepted: false,
      termsAccepted: false,
      privacyAcknowledged: false,
    });
    try {
      const next=await portalRequest<Offer>("/networks/participation/quote",{body:{network,...(local?{cityNetworkSlugs:cities}:{})}});
      if(sequence===quoteSequence.current) setOffer(next);
    } catch (e) {
      if(sequence===quoteSequence.current) setOffer(null);
      if(sequence===quoteSequence.current) setError(
        e instanceof Error ? e.message : "Kosten konnten nicht geladen werden.",
      );
    } finally {
      if(sequence===quoteSequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    if (step === 3) void loadOffer();
  }, [step]);
  function chooseCities(cities:string[]) {
    const current=parseMonthlyContribution(contribution,990)??citySelectionMinimum(selectedCities.length);
    const extra=Math.max(0,current-citySelectionMinimum(selectedCities.length));
    setSelectedCities(cities);
    setContribution(selectedContributionText(citySelectionMinimum(cities.length)+extra));
    void loadOffer(cities);
  }
  function field(name: keyof typeof fields) {
    return {
      value: fields[name],
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setFields((old) => ({ ...old, [name]: e.target.value })),
    };
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    if (!offer) return;
    if(contributionUnavailable){setError("Ihr gewählter Beitrag kann noch nicht gebucht werden. Das neue Beitragsmodell ist in diesem Netzwerk noch nicht aktiviert. Es erfolgt keine Buchung zu einem anderen Preis.");return;}
    if(offer.contribution && selectedCents===null){setError("Bitte einen gültigen Monatsbeitrag eingeben.");return;}
    setBusy(true);
    try {
      const result=await portalRequest<{invite?:string}>("/networks/participation/request", {
        body: {
          ...fields,
          accurate,
          ...consents,
          renewalAccepted: new FormData(event.currentTarget).get("renewalAccepted") === "on",
          network,
          offerVersion: offer.version,
          ...(local?{cityNetworkSlugs:selectedCities}:{}),
          ...(offer.contribution?{selectedMonthlyNetCents:selectedCents}:{}),
          referral: new URLSearchParams(window.location.search).get("ref"),
          mailingToken: authorizedMailingToken(),
        },
      });
      setOnboardingInvite(result.invite||"");
      setSent(true);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Die Anfrage konnte nicht gesendet werden.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (sent)
    return (
      <section role="status">
        <h1>
          <NetworkText id="ui.network-participation-request.4e69eef931053457">
            {local ? "Ihre Registrierung ist angelegt." : "Danke für deine Teilnahmeanfrage."}
          </NetworkText>
        </h1>
        <p>
          <NetworkText id="ui.network-participation-request.ab2699c4d79ce245">
            {local ? "Bestätigen Sie Ihre E-Mail-Adresse über den zugesandten Link. Danach melden Sie sich an und schließen die Buchung mit Ihren Rechnungsdaten ab. Eine Betreiberfreigabe ist nicht erforderlich." : "Falls noch nicht erfolgt, bestätige bitte deine E-Mail-Adresse über den zugesandten Link. Wir prüfen deine Zugehörigkeit und informieren dich über die Freigabe."}
          </NetworkText>
        </p>
        <p>
          {local ? "Ihre Stadtauswahl und Ihr Beitrag bleiben gespeichert. Nach der verbindlichen Buchung werden ausschließlich die gebuchten Stadtnetzwerke aktiviert. Zwischen diesen können Sie mit demselben Zugang wechseln." : "Deine Bestätigungen sind gespeichert. Bis zur Freigabe bleiben Netzwerkinhalte und Unternehmensanlage gesperrt. Danach schließt du die Buchung mit deinen Rechnungsangaben ab und richtest deine Unternehmensseite ein."}
        </p>
        {local && <Link className="primary linkButton" href={`/anmelden?network=${encodeURIComponent(network)}&invite=${encodeURIComponent(onboardingInvite)}` as never}>Anmelden und Buchung abschließen</Link>}
      </section>
    );
  return (
    <>
      <p aria-live="polite">
        <NetworkText id="ui.network-participation-request.41b8e19043ca3331">
          Schritt{" "}
        </NetworkText>
        {step}
        <NetworkText id="ui.network-participation-request.5285b75ab3fa0ae4">
          von 3 ·
        </NetworkText>{" "}
        <NetworkText id="ui.network-participation-request.eaf72dd099f9ced8">
          {step === 1
            ? (local ? "Sie und Ihr Unternehmen" : "Du und dein Unternehmen")
            : step === 2
              ? (local ? "Ihr Zugang" : "Dein Zugang")
              : "Kosten & Bestätigung"}
        </NetworkText>
      </p>
      <progress
        value={step}
        max={3}
        aria-label={local?"Fortschritt der Registrierung":"Fortschritt der Teilnahmeanfrage"}
        style={{ width: "100%", accentColor: "var(--auth-primary, #5267d8)" }}
      />
      <h1>
        <NetworkText id="ui.network-participation-request.9aa52fab6f2a139d">
          {step === 1
            ? "Lernen wir uns kennen."
            : step === 2
              ? (local ? "Ihr persönlicher Zugang." : "Dein persönlicher Zugang.")
              : "Alles auf einen Blick."}
        </NetworkText>
      </h1>
      <form className="formGrid participationWizard" onSubmit={submit}>
        {hasSelectedContribution && <div className="full" role="status">
          <strong>Ihr gewählter Beitrag: {selectedCents === null ? "Bitte prüfen" : `${money(selectedCents)} netto pro Monat`}</strong>
          {selectedCents !== null && <p>Für zwölf Monate: {money(selectedCents * 12)} netto zuzüglich Umsatzsteuer. Ihre Auswahl bleibt für dieses Stadtnetzwerk gespeichert.</p>}
          {contributionUnavailable && <p className="error">Vorschau: Das neue Beitragsmodell ist für dieses Netzwerk noch nicht aktiviert. Ihr Betrag wird nicht durch den bisherigen Preis ersetzt. Eine Buchung ist erst nach Aktivierung möglich.</p>}
        </div>}
        {step === 1 && (
          <>
            <label>
              <NetworkText id="ui.network-participation-request.d2d77b6ffa7084f7">
                Vorname
              </NetworkText>
              <input
                {...field("firstName")}
                required
                minLength={2}
                maxLength={100}
                autoComplete="given-name"
              />
            </label>
            <label>
              <NetworkText id="ui.network-participation-request.b25358edd497f128">
                Nachname
              </NetworkText>
              <input
                {...field("lastName")}
                required
                minLength={2}
                maxLength={100}
                autoComplete="family-name"
              />
            </label>
            <label className="full">
              <NetworkText id="ui.network-participation-request.6eb0f94937ba38da">
                Unternehmen
              </NetworkText>
              <input
                {...field("company")}
                required
                minLength={2}
                maxLength={200}
                autoComplete="organization"
              />
            </label>
            <label className="full">
              <NetworkText id="ui.network-participation-request.0ad05980a9d1b011">
                {local ? "Firmensitz" : network === "unternehmerfreunde" ? "Dein Bezug zu den Unternehmerfreunden" : "Dein Bezug zum Business-Bereich"}
              </NetworkText>
              <select {...field("affiliation")} required>
                <option value="" disabled>
                  Bitte auswählen
                </option>
                {local ? (
                  <><option>Unternehmenssitz in {city}</option><option>Standort oder geschäftlich in {city} aktiv</option></>
                ) : network === "unternehmerfreunde" ? (
                  <>
                    <option>Mitglied der Unternehmerfreunde</option>
                    <option>Interesse an einer Mitgliedschaft</option>
                    <option>Sonstiger Bezug</option>
                  </>
                ) : (
                  <>
                    <option>Hospitality-/VIP-Gast</option>
                    <option>Unternehmenspartner/Sponsor</option>
                    <option>Sonstiger Bezug</option>
                  </>
                )}
              </select>
            </label>
            <label className="full legalConsent">
              <input
                type="checkbox"
                required
                checked={accurate}
                onChange={(e) => setAccurate(e.target.checked)}
              />
              <span>
                <NetworkText id="ui.network-participation-request.b73244b9024bebc4">
                  {local?"Ich bestätige, dass meine Angaben korrekt sind. Nach E-Mail-Bestätigung und Buchung wird mein Zugang aktiviert.":"Ich bestätige, dass meine Angaben korrekt sind. Mein Zugang wird erst nach Prüfung freigeschaltet."}
                </NetworkText>
              </span>
            </label>
            {local && baseOffer?.cityNetworks && <CityNetworkSelection networks={baseOffer.cityNetworks} selected={selectedCities} primary={network} onChange={chooseCities} />}
          </>
        )}
        {step === 2 && (
          <>
            <label className="full">
              <NetworkText id="ui.network-participation-request.3ad73fa86b5781ef">
                Geschäftliche E-Mail-Adresse
              </NetworkText>
              <input
                {...field("email")}
                type="email"
                required
                autoComplete="email"
              />
            </label>
            <label className="full">
              <NetworkText id="ui.network-participation-request.a36c101570cc4410">
                Passwort
              </NetworkText>
              <input
                {...field("password")}
                type="password"
                required
                minLength={12}
                maxLength={200}
                autoComplete="new-password"
              />
            </label>
            <p className="full">
              <NetworkText id="ui.network-participation-request.d63a30244cc71284">
                {local ? "Mindestens 12 Zeichen mit Groß- und Kleinbuchstaben, Zahl und Sonderzeichen. Haben Sie bereits ein Konto, verwenden Sie Ihr bestehendes Passwort." : "Mindestens 12 Zeichen mit Groß- und Kleinbuchstaben, Zahl und Sonderzeichen. Hast du bereits ein Konto, verwende dein bestehendes Passwort."}
              </NetworkText>
            </p>
          </>
        )}
        {step === 3 && (
          <>
            {loading && (
              <p className="full" role="status">
                <NetworkText id="ui.network-participation-request.84d3e3c181a81e68">
                  Aktuelle Konditionen werden geladen …
                </NetworkText>
              </p>
            )}
            {!offer && !loading && (
              <button
                className="portalSecondary full"
                type="button"
                onClick={()=>loadOffer()}
              >
                <NetworkText id="ui.network-participation-request.b33d7d1271f09534">
                  Kosten erneut laden
                </NetworkText>
              </button>
            )}
            {offer && (
              <>
                <section
                  className="full participationCosts"
                  aria-label="Kostenübersicht"
                >
                  <h2>
                    <NetworkText id="ui.network-participation-request.3bcb8224fc622522">
                      {local ? "Ihre Portalnutzung" : "Deine Portalnutzung"}
                    </NetworkText>
                  </h2>
                  {offer.contribution && !offer.launchPromotion?.available && <MemberContributionField value={contribution} minimum={offer.contribution.minimumMonthlyNetCents} onChange={value=>{setContribution(value);const cents=parseMonthlyContribution(value,offer.contribution!.minimumMonthlyNetCents);if(cents!==null)saveContributionSelection(network,cents);setConsents(old=>({...old,costsAccepted:false}));}}/>}
                  <LaunchPromotionNotice promotion={offer.launchPromotion} monthlyNetCents={offer.monthlyNetCents}/>
                  {offer.centrallyFunded ? (
                    <p>
                      <NetworkText id="ui.network-participation-request.d9ded7717e76f81b">
                        {local ? "Das Netzwerk übernimmt die Kosten. Für Sie entstehen keine Mitgliedsgebühren." : "Das Netzwerk übernimmt die Kosten. Für dich entstehen keine Mitgliedsgebühren."}
                      </NetworkText>
                    </p>
                  ) : (
                    <div hidden={!!offer.launchPromotion?.available}>
                      {offer.billing?.freeUntil && (
                        <p>
                          <NetworkText id="ui.network-participation-request.06b746897b686912">
                            Kostenlos bis
                          </NetworkText>{" "}
                          <strong>{date(offer.billing.freeUntil)}</strong>.
                        </p>
                      )}
                      <p>
                        {offer.billing?.paidFrom
                          ? `${date(offer.billing.paidFrom)} bis ${date(offer.billing.paidThrough)}`
                          : `Laufzeit: ${offer.months} Monate`}{" "}
                        <NetworkText id="ui.network-participation-request.c968dfb54522c7c8">
                          · alle Portal-Funktionen
                        </NetworkText>
                      </p>
                      <dl
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr auto",
                          gap: "10px",
                          margin: "16px 0",
                        }}
                      >
                        <dt>
                          <NetworkText id="ui.network-participation-request.0a35688784f13a3f">
                            Monatspreis netto
                          </NetworkText>
                        </dt>
                        <dd style={{ margin: 0 }}>
                          {money(offer.monthlyNetCents)}
                        </dd>
                        <dt>
                          {offer.months}
                          <NetworkText id="ui.network-participation-request.828d724ce63b4aee">
                            Monate netto
                          </NetworkText>
                        </dt>
                        <dd style={{ margin: 0 }}>
                          {money(offer.annualNetCents)}
                        </dd>
                        <dt>{offer.vatPercent} % MwSt.</dt>
                        <dd style={{ margin: 0 }}>{money(offer.vatCents)}</dd>
                        <dt>
                          <strong>
                            <NetworkText id="ui.network-participation-request.c80147682d6c7500">
                              Gesamtbetrag
                            </NetworkText>
                          </strong>
                        </dt>
                        <dd style={{ margin: 0 }}>
                          <strong>{money(offer.grossCents)}</strong>
                        </dd>
                      </dl>
                      {offer.schedule && (
                        <p>
                          Rechnungsversand: {date(offer.schedule.invoiceDate)}
                          <NetworkText id="ui.network-participation-request.3a67d62f7507529f">
                            · zahlbar bis{" "}
                          </NetworkText>
                          {date(offer.schedule.paymentDueDate)}.
                        </p>
                      )}
                    </div>
                  )}
                </section>
                <label className="full legalConsent">
                  <input
                    type="checkbox"
                    required
                    checked={consents.costsAccepted}
                    onChange={(e) =>
                      setConsents({
                        ...consents,
                        costsAccepted: e.target.checked,
                      })
                    }
                  />
                  <span>{offer.launchPromotion?.available ? "Ich möchte die dargestellte kostenlose Startmitgliedschaft nutzen." : "Ich akzeptiere die dargestellten Kostenbeiträge."}</span>
                </label>
                <label className="full legalConsent">
                  <input
                    type="checkbox"
                    required
                    checked={consents.termsAccepted}
                    onChange={(e) =>
                      setConsents({
                        ...consents,
                        termsAccepted: e.target.checked,
                      })
                    }
                  />
                  <span>
                    Ich akzeptiere die{" "}
                    <Link href="/agb" target="_blank" rel="noopener noreferrer">
                      AGB
                    </Link>
                    .
                  </span>
                </label>
                <label className="full legalConsent">
                  <input
                    type="checkbox"
                    required
                    checked={consents.privacyAcknowledged}
                    onChange={(e) =>
                      setConsents({
                        ...consents,
                        privacyAcknowledged: e.target.checked,
                      })
                    }
                  />
                  <span>
                    <NetworkText id="ui.network-participation-request.769921a499fbbb06">
                      Ich habe die
                    </NetworkText>{" "}
                    <Link
                      href="/datenschutz/unternehmen"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Datenschutzhinweise
                    </Link>{" "}
                    <NetworkText id="ui.network-participation-request.ad451e0b070d7207">
                      gelesen und zur Kenntnis genommen.
                    </NetworkText>
                  </span>
                </label>
              </>
            )}
          </>
        )}
        {error && (
          <p className="error full" role="alert">
            {error}
          </p>
        )}
        {step > 1 && (
          <button
            type="button"
            className="portalSecondary"
            disabled={busy}
            onClick={() => {
              setError("");
              setStep(step - 1);
            }}
          >
            <NetworkText id="ui.network-participation-request.548611ce58f71a17">
              Zurück
            </NetworkText>
          </button>
        )}
        <button
          type="submit"
          className="primary full"
          disabled={busy || (step === 3 && (!offer || loading || contributionUnavailable || (!!offer.contribution && selectedCents===null)))}
        >
          <NetworkText id="ui.network-participation-request.adefdfe728e461d5">
            {busy
              ? (local?"Registrierung wird angelegt …":"Anfrage wird gesendet …")
              : step === 3
                ? (local?"Registrieren und E-Mail bestätigen":"Registrieren & Teilnahme anfragen")
                : "Weiter"}
          </NetworkText>
        </button>
      </form>
    </>
  );
}
