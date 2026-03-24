"use client";

import { useEffect, useState } from "react";

const CONSENT_KEY = "cookie_consent";

function pushConsentUpdate(granted: boolean) {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: "consent_update",
    consent: {
      analytics_storage: granted ? "granted" : "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    },
  });
  // Consent Mode v2 update
  if (typeof window.gtag === "function") {
    window.gtag("consent", "update", {
      analytics_storage: granted ? "granted" : "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  }
}

export default function ConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(CONSENT_KEY);
      if (!saved) {
        setVisible(true);
      } else {
        // Obnovíme consent state po page load
        pushConsentUpdate(saved === "granted");
      }
    } catch {
      setVisible(true);
    }
  }, []);

  function handleAccept() {
    try {
      localStorage.setItem(CONSENT_KEY, "granted");
    } catch {}
    pushConsentUpdate(true);
    setVisible(false);
  }

  function handleDecline() {
    try {
      localStorage.setItem(CONSENT_KEY, "denied");
    } catch {}
    pushConsentUpdate(false);
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />

      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className="
            w-full max-w-md rounded-2xl p-6 shadow-2xl
            bg-white dark:bg-slate-900
            border border-slate-200 dark:border-slate-700
          "
        >
          {/* Icon */}
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
            <span className="text-xl">🍪</span>
          </div>

          {/* Heading */}
          <h2 className="mb-2 text-lg font-semibold text-slate-900 dark:text-slate-100">
            Používáme cookies
          </h2>

          {/* Body */}
          <p className="mb-6 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Používáme analytické cookies (Google Analytics) ke sledování návštěvnosti
            a zlepšování tohoto nástroje. Žádné reklamní ani remarketingové cookies
            nepoužíváme. Vaše volba bude uložena pro příští návštěvy.
          </p>

          {/* Buttons */}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              onClick={handleDecline}
              className="
                rounded-lg px-4 py-2 text-sm font-medium transition-colors
                text-slate-600 dark:text-slate-400
                hover:bg-slate-100 dark:hover:bg-slate-800
                border border-slate-200 dark:border-slate-700
              "
            >
              Odmítnout
            </button>
            <button
              onClick={handleAccept}
              className="
                rounded-lg px-4 py-2 text-sm font-medium transition-colors
                bg-slate-900 dark:bg-slate-100
                text-white dark:text-slate-900
                hover:bg-slate-700 dark:hover:bg-slate-300
              "
            >
              Přijmout
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
