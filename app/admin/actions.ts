"use server";

import { redirect } from "next/navigation";

import {
  createAdminClient,
  getAdminSession,
} from "@/lib/supabase/admin-server";


type EnrollmentState = {
  factorId?: string;
  secret?: string;
  qrCode?: string;
  error?: string;
};


// =================================================
// ADMINISTRATOR SIGN-IN
// =================================================

export async function adminSignIn(
  formData: FormData
) {
  const email = String(
    formData.get("email") ?? ""
  ).trim();

  const password = String(
    formData.get("password") ?? ""
  );

  if (
    !email ||
    !password ||
    email.length > 254 ||
    password.length > 1024
  ) {
    redirect("/admin/login?error=invalid");
  }

  const supabase =
    await createAdminClient();

  const { error } =
    await supabase.auth.signInWithPassword({
      email,
      password,
    });

  if (error) {
    redirect("/admin/login?error=invalid");
  }

  const session =
    await getAdminSession();

  if (!session) {
    await supabase.auth.signOut({
      scope: "local",
    });

    redirect("/admin/login?error=invalid");
  }

  redirect("/admin");
}


// =================================================
// ADMINISTRATOR SIGN-OUT
// =================================================

export async function adminSignOut() {
  const supabase =
    await createAdminClient();

  const { error } =
    await supabase.auth.signOut({
      scope: "local",
    });

  if (error) {
    redirect("/admin?error=logout");
  }

  redirect("/admin/login");
}


// =================================================
// NORMALIZE SUPABASE QR CODE
// =================================================

function normalizeQrCode(
  value: string
): string | null {
  const qr = value.trim();

  if (!qr || qr.length > 200000) {
    return null;
  }

  // Accept Supabase-generated SVG data URLs.

  if (
    /^data:image\/svg\+xml;base64,/i.test(qr)
  ) {
    return qr;
  }

  if (
    /^data:image\/svg\+xml(?:;charset=utf-8|;utf-8)?,/i.test(qr)
  ) {
    const comma = qr.indexOf(",");

    const payload = qr.slice(comma + 1);

    try {
      const svg = payload.trim().startsWith("<")
        ? payload
        : decodeURIComponent(payload);

      return (
        "data:image/svg+xml;base64," +
        Buffer.from(svg, "utf8").toString("base64")
      );
    } catch {
      return null;
    }
  }

  // Support raw SVG if returned by the SDK.

  if (
    qr.startsWith("<svg") ||
    qr.startsWith("<?xml")
  ) {
    return (
      "data:image/svg+xml;base64," +
      Buffer.from(qr, "utf8").toString("base64")
    );
  }

  return null;
}


// =================================================
// ENROLL AUTHENTICATOR AND GENERATE QR CODE
// =================================================

export async function enrollAdminMfa(
  _previousState: EnrollmentState,
  _formData: FormData
): Promise<EnrollmentState> {
  const session =
    await getAdminSession();

  if (!session) {
    return {
      error:
        "Administrator authentication required.",
    };
  }

  if (session.mfaVerified) {
    return {
      error:
        "An authenticated MFA session already exists.",
    };
  }

  const { supabase } = session;

  const {
    data: factors,
    error: factorsError,
  } = await supabase.auth.mfa.listFactors();

  if (factorsError || !factors) {
    return {
      error:
        "Unable to retrieve authenticator settings.",
    };
  }

  // Never allow password-only sessions to
  // replace an existing verified authenticator.

  if (
    factors.all.some(
      (factor) =>
        factor.status === "verified"
    )
  ) {
    return {
      error:
        "Use your existing verified authenticator.",
    };
  }

  // Remove incomplete authenticator enrollments.

  for (const factor of factors.all) {
    if (
      factor.status === "unverified" &&
      factor.factor_type === "totp"
    ) {
      const { error } =
        await supabase.auth.mfa.unenroll({
          factorId: factor.id,
        });

      if (error) {
        return {
          error:
            "Unable to restart authenticator setup.",
        };
      }
    }
  }

  const { data, error } =
    await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName:
        "Pharmatide Labs Administrator",
      issuer: "Pharmatide Labs",
    });

  if (
    error ||
    !data ||
    data.type !== "totp"
  ) {
    return {
      error:
        "Unable to enroll authenticator.",
    };
  }

  const qrCode = normalizeQrCode(
    data.totp.qr_code
  );

  return {
    factorId: data.id,
    secret: data.totp.secret,
    qrCode: qrCode ?? undefined,
  };
}


// =================================================
// VERIFY AUTHENTICATOR CODE
// =================================================

export async function verifyAdminMfa(
  _previousState: string | null,
  formData: FormData
): Promise<string | null> {
  const session =
    await getAdminSession();

  if (!session) {
    return "Administrator authentication required.";
  }

  if (session.mfaVerified) {
    redirect("/admin");
  }

  const factorId = String(
    formData.get("factorId") ?? ""
  );

  const code = String(
    formData.get("code") ?? ""
  ).trim();

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (
    !uuidPattern.test(factorId) ||
    !/^\d{6}$/.test(code)
  ) {
    return "Enter a valid six-digit code.";
  }

  const { supabase } = session;

  const {
    data: factors,
    error: factorsError,
  } = await supabase.auth.mfa.listFactors();

  if (factorsError || !factors) {
    return "Unable to retrieve authenticator.";
  }

  const factor = factors.all.find(
    (entry) =>
      entry.id === factorId &&
      entry.factor_type === "totp"
  );

  if (!factor) {
    return "Authenticator unavailable.";
  }

  const existingVerifiedFactor =
    factors.all.some(
      (entry) =>
        entry.status === "verified"
    );

  if (
    existingVerifiedFactor &&
    factor.status !== "verified"
  ) {
    return "Use your existing verified authenticator.";
  }

  const { error } =
    await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });

  if (error) {
    return "Invalid or expired authenticator code.";
  }

  redirect("/admin");
}
