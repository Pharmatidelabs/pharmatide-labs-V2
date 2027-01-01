
"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

import {
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  Loader2,
} from "lucide-react";

interface CheckoutTurnstileProps {
  onTokenChange: (token: string | null) => void;
  resetKey: number;
}

interface TurnstileOptions {
  sitekey: string;
  action: string;
  theme: "dark";
  size: "flexible" | "compact";
  appearance: "always";
  execution: "render";
  retry: "never";
  "refresh-expired": "manual";
  "refresh-timeout": "manual";
  "response-field": false;
  callback: (token: string) => void;
  "error-callback": (code: string | number) => boolean;
  "expired-callback": () => void;
  "timeout-callback": () => void;
  "unsupported-callback": () => void;
}

interface TurnstileAPI {
  render: (
    container: HTMLElement,
    options: TurnstileOptions
  ) => string;

  remove: (widgetId: string) => void;
}

type VerificationStatus =
  | "loading"
  | "verifying"
  | "verified"
  | "expired"
  | "error";

const SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";

const SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function getTurnstile(): TurnstileAPI | undefined {
  return (
    window as Window & {
      turnstile?: TurnstileAPI;
    }
  ).turnstile;
}

function getErrorMessage(code: string): string {
  switch (code) {
    case "SITE_KEY_MISSING":
      return "The public security key is missing.";

    case "SCRIPT_LOAD_FAILED":
      return "The Cloudflare security script could not load.";

    case "SCRIPT_LOAD_TIMEOUT":
      return "The security script took too long to load.";

    case "API_UNAVAILABLE":
      return "The Cloudflare security API is unavailable.";

    case "CONTAINER_UNAVAILABLE":
      return "The security widget container is unavailable.";

    case "110100":
    case "110110":
      return "Cloudflare rejected the configured Site Key.";

    case "110200":
      return "This website hostname is not authorized.";

    case "200500":
      return "The security iframe could not load.";

    case "TOKEN_EXPIRED":
      return "Security verification expired. Please verify again.";

    case "CHALLENGE_TIMEOUT":
      return "Security verification timed out.";

    case "BROWSER_UNSUPPORTED":
      return "This browser could not complete verification.";

    case "INVALID_TOKEN":
      return "Cloudflare returned an invalid verification token.";

    case "WIDGET_RENDER_FAILED":
      return "The security widget could not initialize.";

    default:
      return "Security verification could not be completed.";
  }
}

export default function CheckoutTurnstile({
  onTokenChange,
  resetKey,
}: CheckoutTurnstileProps) {

  const containerRef = useRef<HTMLDivElement>(null);

  const callbackRef = useRef(onTokenChange);

  const [scriptReady, setScriptReady] = useState(false);

  const [retryCount, setRetryCount] = useState(0);

  const [status, setStatus] =
    useState<VerificationStatus>("loading");

  const [errorCode, setErrorCode] = useState("");

  const [errorDetail, setErrorDetail] = useState("");

  useEffect(() => {
    callbackRef.current = onTokenChange;
  }, [onTokenChange]);

  // Check script configuration and loading.

  useEffect(() => {

    if (!SITE_KEY) {
      callbackRef.current(null);
      setErrorCode("SITE_KEY_MISSING");
      setStatus("error");
      return;
    }

    if (scriptReady) return;

    const timer = window.setTimeout(() => {
      callbackRef.current(null);
      setErrorCode("SCRIPT_LOAD_TIMEOUT");
      setStatus("error");
    }, 15000);

    return () => window.clearTimeout(timer);

  }, [scriptReady]);

  // Render directly once Next.js confirms
  // that the Cloudflare script has loaded.
  //
  // IMPORTANT:
  // Do not call turnstile.ready() here.
  // The script is loaded asynchronously by Next.js.

  useEffect(() => {

    callbackRef.current(null);

    if (!SITE_KEY || !scriptReady) return;

    const api = getTurnstile();
    const container = containerRef.current;

    if (!api || typeof api.render !== "function") {
      setErrorCode("API_UNAVAILABLE");
      setStatus("error");
      return;
    }

    if (!container) {
      setErrorCode("CONTAINER_UNAVAILABLE");
      setStatus("error");
      return;
    }

    let active = true;
    let widgetId: string | null = null;

    function fail(
      code: string,
      nextStatus: VerificationStatus = "error",
      detail = ""
    ) {
      if (!active) return;

      callbackRef.current(null);

      setErrorCode(code);
      setErrorDetail(detail);
      setStatus(nextStatus);
    }

    setErrorCode("");
    setErrorDetail("");
    setStatus("verifying");

    try {

      // Direct explicit rendering.
      // No redundant ready() initialization.

      widgetId = api.render(container, {

        sitekey: SITE_KEY,

        action: "checkout",

        theme: "dark",

        size:
          container.clientWidth >= 300
            ? "flexible"
            : "compact",

        appearance: "always",

        execution: "render",

        retry: "never",

        "refresh-expired": "manual",

        "refresh-timeout": "manual",

        "response-field": false,

        callback: (token) => {

          if (!active) return;

          if (
            typeof token !== "string" ||
            token.length === 0 ||
            token.length > 2048
          ) {
            fail("INVALID_TOKEN");
            return;
          }

          setErrorCode("");
          setErrorDetail("");
          setStatus("verified");

          callbackRef.current(token);
        },

        "error-callback": (code) => {

          const normalized = String(code);

          fail(
            /^\d{6}$/.test(normalized)
              ? normalized
              : "CHALLENGE_FAILED"
          );

          return true;
        },

        "expired-callback": () => {
          fail("TOKEN_EXPIRED", "expired");
        },

        "timeout-callback": () => {
          fail("CHALLENGE_TIMEOUT", "expired");
        },

        "unsupported-callback": () => {
          fail("BROWSER_UNSUPPORTED");
        },

      });

    } catch (error) {

      // Preserve the actual initialization exception
      // during troubleshooting. No secret key or
      // customer information is passed to render().

      const detail =
        error instanceof Error
          ? error.message
              .replace(/[\u0000-\u001F\u007F]/g, " ")
              .slice(0, 300)
          : "Unknown initialization exception.";

      fail(
        "WIDGET_RENDER_FAILED",
        "error",
        detail
      );

    }

    return () => {

      active = false;

      callbackRef.current(null);

      if (widgetId !== null) {
        try {
          api.remove(widgetId);
        } catch {
          // Remove any remaining widget elements.
        }
      }

      container.replaceChildren();
    };

  }, [scriptReady, resetKey, retryCount]);

  function retryVerification() {

    callbackRef.current(null);

    if (!scriptReady) {
      window.location.reload();
      return;
    }

    setErrorCode("");
    setErrorDetail("");
    setStatus("verifying");

    setRetryCount((current) => current + 1);
  }

  const requiresRetry =
    status === "error" || status === "expired";

  return (
    <section
      aria-label="Checkout security verification"
      className="min-w-0 space-y-3 rounded-xl border border-[#493064] bg-[#100c17] p-3 sm:p-4"
    >

      {SITE_KEY && (
        <Script
          id="pharmatide-checkout-turnstile"
          src={SCRIPT_URL}
          strategy="afterInteractive"
          onReady={() => {
            setScriptReady(true);
          }}
          onError={() => {
            callbackRef.current(null);
            setErrorCode("SCRIPT_LOAD_FAILED");
            setStatus("error");
          }}
        />
      )}

      <div className="flex items-center gap-2">
        <ShieldCheck
          size={19}
          className="shrink-0 text-purple-300"
          aria-hidden="true"
        />

        <h3 className="text-sm font-semibold text-white">
          Secure Checkout
        </h3>
      </div>

      <div
        ref={containerRef}
        className="min-w-0 max-w-full"
      />

      <div aria-live="polite">

        {status === "verified" ? (

          <div className="flex items-center gap-2 text-xs font-medium text-green-300">

            <ShieldCheck
              size={16}
              aria-hidden="true"
            />

            Security verification completed.

          </div>

        ) : requiresRetry ? (

          <div
            role="alert"
            className="space-y-3 rounded-lg border border-[#685025] bg-[#352a16] p-3"
          >

            <div className="flex items-start gap-2 text-amber-200">

              <AlertCircle
                size={17}
                className="shrink-0"
                aria-hidden="true"
              />

              <p className="text-sm leading-relaxed">
                {getErrorMessage(errorCode)}
              </p>

            </div>

            <div className="space-y-2 rounded-lg border border-[#685025] bg-[#211a10] p-3 text-xs text-gray-300">

              <p>
                Error code:{" "}
                <span className="font-mono text-amber-200">
                  {errorCode}
                </span>
              </p>

              {errorDetail && (
                <p className="break-words font-mono leading-relaxed">
                  {errorDetail}
                </p>
              )}

              <p>
                Script: {scriptReady ? "Loaded" : "Not loaded"}
              </p>

            </div>

            <button
              type="button"
              onClick={retryVerification}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#493064] bg-[#302044] px-3 py-2 text-sm font-medium text-purple-200"
            >

              <RefreshCw
                size={16}
                aria-hidden="true"
              />

              {scriptReady
                ? "Verify Again"
                : "Reload Checkout"}

            </button>

          </div>

        ) : (

          <div className="flex items-center gap-2 text-xs text-gray-400">

            <Loader2
              size={15}
              className="shrink-0 animate-spin"
              aria-hidden="true"
            />

            {status === "loading"
              ? "Loading security verification..."
              : "Completing security verification..."}

          </div>

        )}

      </div>

      <p className="text-xs leading-relaxed text-gray-400">
        Security verification helps protect our
        website against automated and fraudulent
        checkout submissions.
      </p>

    </section>
  );
}
