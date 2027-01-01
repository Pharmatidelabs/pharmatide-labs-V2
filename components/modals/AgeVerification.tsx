
"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ShieldCheck, ShieldAlert } from "lucide-react";

const STORAGE_KEY = "pharmatide_age_confirmation_v1";

const SESSION_KEY = "pharmatide_age_session_v1";

const REMEMBER_DURATION =
  30 * 24 * 60 * 60 * 1000;

type GateStatus =
  | "checking"
  | "required"
  | "allowed"
  | "denied";

export default function AgeVerification() {
  const [status, setStatus] =
    useState<GateStatus>("checking");

  const [remember, setRemember] = useState(false);

  const dialogRef =
    useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try {
      const stored =
        localStorage.getItem(STORAGE_KEY);

      if (stored) {
        const expiresAt = Number(stored);

        if (
          Number.isFinite(expiresAt) &&
          expiresAt > Date.now()
        ) {
          setStatus("allowed");
          return;
        }

        localStorage.removeItem(STORAGE_KEY);
      }

      if (
        sessionStorage.getItem(SESSION_KEY) ===
        "confirmed"
      ) {
        setStatus("allowed");
        return;
      }
    } catch {
      // Continue with the age gate if storage
      // is unavailable.
    }

    setStatus("required");
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (
      status !== "required" &&
      status !== "denied"
    ) {
      return;
    }

    if (dialog && !dialog.open) {
      dialog.showModal();
    }

    const previousOverflow =
      document.body.style.overflow;

    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow =
        previousOverflow;

      if (dialog?.open) {
        dialog.close();
      }
    };
  }, [status]);

  function confirmAge() {
    try {
      if (remember) {
        localStorage.setItem(
          STORAGE_KEY,
          String(Date.now() + REMEMBER_DURATION)
        );
      } else {
        sessionStorage.setItem(
          SESSION_KEY,
          "confirmed"
        );
      }
    } catch {
      // Access is still available for this page
      // when browser storage is unavailable.
    }

    setStatus("allowed");
  }

  function denyAccess() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Storage may be unavailable.
    }

    setStatus("denied");
  }

  if (
    status === "checking" ||
    status === "allowed"
  ) {
    return null;
  }

  return (
    <dialog
      ref={dialogRef}
      className="
        fixed inset-0 m-auto
        max-h-[90dvh]
        w-[calc(100%-32px)]
        max-w-[460px]
        overflow-y-auto
        rounded-2xl
        border border-purple-500/60
        bg-[#150d22]
        p-6 text-white
        shadow-2xl
        backdrop:bg-black/80
        backdrop:backdrop-blur-sm
        sm:p-8
      "
      aria-labelledby="age-gate-title"
      aria-describedby="age-gate-description"
      onCancel={(event) => {
        event.preventDefault();
      }}
    >
      <div className="mx-auto mb-6 w-full max-w-[230px] rounded-lg bg-white p-3">
        <Image
          src="/images/branding/pharmatide-logo.png"
          alt="Pharmatide Labs"
          width={330}
          height={78}
          className="h-auto w-full"
        />
      </div>

      {status === "denied" ? (
        <div className="text-center">
          <ShieldAlert
            size={44}
            className="mx-auto mb-4 text-purple-400"
            aria-hidden="true"
          />

          <h2
            id="age-gate-title"
            className="text-2xl font-bold"
          >
            Access Denied
          </h2>

          <p
            id="age-gate-description"
            className="mt-4 text-sm leading-7 text-purple-200"
          >
            You must be at least 21 years of age
            to access this website.
          </p>

          <p className="mt-4 text-xs text-purple-300">
            Please close this browser tab.
          </p>
        </div>
      ) : (
        <>
          <ShieldCheck
            size={42}
            className="mx-auto mb-4 text-purple-400"
            aria-hidden="true"
          />

          <h2
            id="age-gate-title"
            className="text-center text-2xl font-bold"
          >
            Age Verification Required
          </h2>

          <p
            id="age-gate-description"
            className="mt-5 text-center text-sm leading-7 text-[#cfc3dd]"
          >
            You must be 21 years of age or older
            to access the Pharmatide Labs website.
            Please confirm your age before
            continuing.
          </p>

          <p className="mt-6 text-center text-base font-semibold">
            Are you 21 years of age or older?
          </p>

          <label className="mt-5 flex cursor-pointer items-center justify-center gap-3 text-sm text-purple-200">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) =>
                setRemember(event.target.checked)
              }
              className="h-5 w-5 accent-purple-600"
            />

            Remember me
          </label>

          <div className="mt-7 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={confirmAge}
              className="
                min-h-[50px]
                rounded-lg
                bg-gradient-to-r
                from-[#6500df]
                to-[#8b12cf]
                px-3 py-3
                text-sm font-semibold
                text-white
                hover:brightness-110
              "
            >
              Yes, I am 21+
            </button>

            <button
              type="button"
              onClick={denyAccess}
              className="
                min-h-[50px]
                rounded-lg
                bg-white
                px-3 py-3
                text-sm font-semibold
                text-[#210d40]
                hover:bg-purple-100
              "
            >
              No
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
