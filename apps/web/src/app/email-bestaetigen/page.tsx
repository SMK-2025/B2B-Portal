"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SiteFooter, SiteHeader } from "../components/site-chrome";
import {
  NetworkAuthFrame,
  useNetworkBrand,
} from "../components/network-auth-brand";
import { portalRequest } from "../lib/portal-api";

function Confirmation() {
  const token = useSearchParams().get("token") ?? "";
  const network = useSearchParams().get("network") ?? "";
  const invite = useSearchParams().get("invite") ?? "";
  const [state, setState] = useState<"loading" | "success" | "error">(
    "loading",
  );
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setMessage("Der Bestätigungscode fehlt.");
      setState("error");
      return;
    }
    portalRequest("/auth/verify-email", { body: { token } })
      .then(() => setState("success"))
      .catch((error) => {
        setMessage(
          error instanceof Error
            ? error.message
            : "Der Link konnte nicht bestätigt werden.",
        );
        setState("error");
      });
  }, [token]);

  if (state === "loading")
    return (
      <>
        <h1>E-Mail wird bestätigt</h1>
        <p className="lead">Bitte warten Sie einen kurzen Moment.</p>
      </>
    );
  if (state === "success")
    return (
      <div className="success">
        <div className="check">✓</div>
        <h1>E-Mail bestätigt</h1>
        <p className="lead">
          Ihre E-Mail-Adresse ist bestätigt. Melden Sie sich an, um die
          Registrierung fortzusetzen und Ihre Buchung zu den angezeigten Konditionen
          abzuschließen. Die E-Mail-Bestätigung allein ist noch keine Buchung und
          aktiviert keine zusätzlichen Netzwerke.
        </p>
        <Link
          className="primary linkButton"
          href={
            (network
              ? `/anmelden?network=${encodeURIComponent(network)}${invite ? `&invite=${encodeURIComponent(invite)}` : ""}`
              : "/anmelden") as never
          }
        >
          Anmeldung & Registrierung fortsetzen
        </Link>
      </div>
    );
  return (
    <>
      <h1>Bestätigung nicht möglich</h1>
      <p className="error" role="alert">
        {message}
      </p>
      <p>
        Falls Sie die Adresse bereits bestätigt haben, können Sie sich direkt
        anmelden. Eine erneute Registrierung ist nicht erforderlich.
      </p>
      <Link
        className="primary linkButton"
        href={
          (network
            ? `/anmelden?network=${encodeURIComponent(network)}${invite ? `&invite=${encodeURIComponent(invite)}` : ""}`
            : "/anmelden") as never
        }
      >
        Zur Anmeldung
      </Link>
    </>
  );
}

export default function EmailBestaetigenPage() {
  const [network, setNetwork] = useState("");
  useEffect(
    () =>
      setNetwork(
        new URLSearchParams(window.location.search).get("network") || "",
      ),
    [],
  );
  const brand = useNetworkBrand(network);
  const confirmation = (
    <section className="authCard authCardV2">
      <p className="sectionKicker">E-MAIL-PRÜFUNG</p>
      <Suspense
        fallback={<p className="lead">Bestätigungslink wird geprüft …</p>}
      >
        <Confirmation />
      </Suspense>
    </section>
  );
  if (brand)
    return (
      <NetworkAuthFrame brand={brand} kind="register">
        {confirmation}
      </NetworkAuthFrame>
    );
  return (
    <main className="v2">
      <SiteHeader />
      <section className="authPage loginPage">
        <aside className="authStory">
          <span>SICHERER ZUGANG</span>
          <h1>Ein Klick bis zu Ihrem Unternehmensnetzwerk.</h1>
          <p>
            Die Bestätigung schützt Unternehmenskonten und stellt sicher, dass
            Benachrichtigungen zuverlässig ankommen.
          </p>
        </aside>
        {confirmation}
      </section>
      <SiteFooter />
    </main>
  );
}
