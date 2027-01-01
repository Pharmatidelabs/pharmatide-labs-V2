
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";


// =================================================
// PRODUCT VISIBILITY TYPES
// =================================================

export type ProductVisibilityActionResult =
  | {
      success: true;
      published: boolean;
    }
  | {
      success: false;
      message: string;
    };

interface ProductVisibilityToggleProps {
  productId: string;
  productName: string;
  published: boolean;
  reviewStatus: string;
  compact?: boolean;

  setVisibilityAction: (
    productId: string,
    nextPublished: boolean,
    expectedPublished: boolean
  ) => Promise<ProductVisibilityActionResult>;
}


// =================================================
// PRODUCT VISIBILITY COMPONENT
// =================================================

export default function ProductVisibilityToggle({

  productId,
  productName,
  published,
  reviewStatus,
  compact = false,
  setVisibilityAction,

}: ProductVisibilityToggleProps) {

  const router = useRouter();

  const [visible, setVisible] =
    useState(published);

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState("");

  const [message, setMessage] =
    useState("");

  const savingRef = useRef(false);


  // Synchronize with refreshed server data.

  useEffect(() => {
    setVisible(published);
  }, [productId, published]);


  const verificationRequired =
    !visible && reviewStatus !== "verified";

  const disabled =
    saving || verificationRequired;


  // ===============================================
  // SAVE PRODUCT VISIBILITY
  // ===============================================

  async function changeVisibility() {

    if (savingRef.current || disabled) {
      return;
    }

    const nextPublished = !visible;

    const confirmation = nextPublished

      ? `Show ${productName} on the website again?\n\nIts existing product information and saved display positions will be preserved.`

      : `Hide ${productName} from the website?\n\nThe product will remain in your admin catalog. Its images, prices, inventory and saved display positions will not be deleted.`;


    if (!window.confirm(confirmation)) {
      return;
    }


    savingRef.current = true;

    setSaving(true);
    setError("");
    setMessage("");


    try {

      const result =
        await setVisibilityAction(

          productId,

          nextPublished,

          visible

        );


      if (!result.success) {

        setError(
          result.message ||
          "Visibility could not be updated."
        );

        router.refresh();

        return;

      }


      // Only update after database confirmation.

      setVisible(result.published);

      setMessage(

        result.published

          ? "Product is now visible."

          : "Product is now hidden."

      );


      // Refresh administrative product data.

      router.refresh();


    } catch {

      setError(
        "Unable to confirm the visibility update. Please refresh and try again."
      );

      router.refresh();

    } finally {

      savingRef.current = false;

      setSaving(false);

    }

  }


  // ===============================================
  // VISIBILITY INTERFACE
  // ===============================================

  return (

    <div

      className={

        compact

          ? "min-w-[130px] space-y-2"

          : "space-y-4 rounded-xl border border-[#393344] bg-[#17141e] p-4"

      }

      onClick={(event) => event.stopPropagation()}

    >


      {/* SECTION HEADING */}

      {!compact && (

        <div className="space-y-1">

          <h3 className="text-sm font-semibold text-white">

            Product Visibility

          </h3>

          <p className="text-xs leading-relaxed text-[#a5a0af]">

            Control whether this product appears
            on the public website.

          </p>

        </div>

      )}


      {/* STATUS AND TOGGLE */}

      <div className="flex items-center justify-between gap-3">


        {/* CURRENT STATUS */}

        <div className="flex min-w-0 items-center gap-2">

          {visible ? (

            <Eye

              size={16}

              className="shrink-0 text-emerald-400"

              aria-hidden="true"

            />

          ) : (

            <EyeOff

              size={16}

              className="shrink-0 text-gray-400"

              aria-hidden="true"

            />

          )}


          <span

            className={

              visible

                ? "text-xs font-medium text-emerald-400"

                : "text-xs font-medium text-gray-400"

            }

          >

            {visible ? "Visible" : "Hidden"}

          </span>

        </div>


        {/* ACCESSIBLE VISIBILITY SWITCH */}

        <button

          type="button"

          role="switch"

          aria-checked={visible}

          aria-label={`Display ${productName} on website`}

          aria-busy={saving}

          disabled={disabled}

          onClick={changeVisibility}

          title={

            verificationRequired

              ? "Product verification is required"

              : visible

                ? "Hide product from website"

                : "Show product on website"

          }

          className={[

            "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full",

            "transition-colors duration-200",

            "focus-visible:outline-none focus-visible:ring-2",

            "focus-visible:ring-purple-400 focus-visible:ring-offset-2",

            "focus-visible:ring-offset-[#17141e]",

            visible

              ? "bg-[#7544ce]"

              : "bg-[#4b4654]",

            disabled

              ? "cursor-not-allowed opacity-60"

              : "cursor-pointer",

          ].join(" ")}

        >

          <span

            className={[

              "flex h-5 w-5 items-center justify-center",

              "rounded-full bg-white shadow-sm",

              "transition-transform duration-200",

              visible

                ? "translate-x-6"

                : "translate-x-1",

            ].join(" ")}

          >

            {saving && (

              <Loader2

                size={13}

                className="animate-spin text-purple-700"

                aria-hidden="true"

              />

            )}

          </span>

        </button>

      </div>


      {/* VERIFICATION RESTRICTION */}

      {verificationRequired && (

        <p className="text-xs leading-relaxed text-amber-300">

          Verification required before publication.

        </p>

      )}


      {/* SAVING STATUS */}

      {saving && (

        <p

          role="status"

          className="text-xs text-purple-300"

        >

          Saving visibility...

        </p>

      )}


      {/* SUCCESS MESSAGE */}

      {message && !saving && !error && (

        <div

          role="status"

          className="flex items-start gap-1.5 text-xs text-emerald-400"

        >

          <CheckCircle2

            size={14}

            className="shrink-0"

            aria-hidden="true"

          />

          <span>{message}</span>

        </div>

      )}


      {/* ERROR MESSAGE */}

      {error && !saving && (

        <div

          role="alert"

          className="flex items-start gap-1.5 text-xs leading-relaxed text-red-300"

        >

          <AlertCircle

            size={14}

            className="shrink-0"

            aria-hidden="true"

          />

          <span>{error}</span>

        </div>

      )}


      {/* PRODUCT INFORMATION NOTICE */}

      {!compact && (

        <div className="rounded-lg border border-[#393344] bg-[#21182f] p-3">

          <p className="text-xs leading-relaxed text-[#c4b5fd]">

            Hiding a product does not delete its
            information, images, inventory,
            collection assignments or saved
            display positions.

          </p>

        </div>

      )}

    </div>

  );

}
