"use client";

import { useEffect, useState } from "react";
import Script from "next/script";

const CONSENT_STORAGE_KEY = "fv_cookie_consent";
const CONSENT_CHANGE_EVENT = "fv-cookie-consent-change";

function hasFullCookieConsent(): boolean {
  try {
    return window.localStorage.getItem(CONSENT_STORAGE_KEY) === "all";
  } catch {
    return false;
  }
}

export function Analytics() {
  const gaId = process.env.NEXT_PUBLIC_GA_ID;
  const [consentGranted, setConsentGranted] = useState(false);

  useEffect(() => {
    const syncConsent = () => {
      setConsentGranted(hasFullCookieConsent());
    };

    syncConsent();

    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === CONSENT_STORAGE_KEY) {
        syncConsent();
      }
    };

    window.addEventListener(CONSENT_CHANGE_EVENT, syncConsent);
    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener(CONSENT_CHANGE_EVENT, syncConsent);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  if (!gaId || !consentGranted) return null;

  return (
    <>
      <Script
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
      />
      <Script
        id="google-analytics-init"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${gaId}', {
              page_path: window.location.pathname,
            });
          `,
        }}
      />
    </>
  );
}
