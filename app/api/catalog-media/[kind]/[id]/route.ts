import { NextResponse } from "next/server";

import {
  createClient,
} from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{
    kind: string;
    id: string;
  }>;
}

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

// Human-readable product image filenames.

const IMAGE_PATH_PATTERN =
  /^[a-z0-9][a-z0-9_-]{0,119}\.(webp|png|jpg|jpeg)$/;

// Preserve existing batch-specific COA paths.

const COA_PATH_PATTERN =
  /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.pdf$/;

const SIGNED_URL_LIFETIME = 60;

const securityHeaders = {

  "Cache-Control":
    "private, no-store, max-age=0",

  "X-Robots-Tag":
    "noindex, nofollow",

  "X-Content-Type-Options":
    "nosniff",

  "Referrer-Policy":
    "no-referrer",

};

function respond(
  status: number,
  error: string
) {

  return NextResponse.json(

    { error },

    {
      status,
      headers: securityHeaders,
    }

  );
}

export async function GET(

  _request: Request,

  context: RouteContext

) {

  try {

    const { kind, id } =
      await context.params;

    // Reject unsupported media types and invalid IDs.

    if (

      (kind !== "image" && kind !== "coa") ||

      !UUID_PATTERN.test(id)

    ) {

      return respond(
        404,
        "Media not found."
      );

    }

    const url =

      process.env.NEXT_PUBLIC_SUPABASE_URL ||

      process.env.SUPABASE_URL;

    const key =

      process.env.SUPABASE_SECRET_KEY ||

      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !key) {

      return respond(
        503,
        "Media service unavailable."
      );

    }

    const supabase = createClient(

      url,

      key,

      {

        auth: {

          persistSession: false,

          autoRefreshToken: false,

          detectSessionInUrl: false,

        },

        global: {

          fetch: (input, init) =>

            fetch(input, {

              ...init,

              cache: "no-store",

            }),

        },

      }

    );

    // Resolve the approved media record.
    // The database remains the authority for access.

    const { data, error } =
      await supabase.rpc(

        "pl_resolve_public_catalog_media",

        {

          p_kind: kind,

          p_media_id: id,

        }

      );

    if (error) {

      return respond(
        503,
        "Media service unavailable."
      );

    }

    if (!data) {

      return respond(
        404,
        "Media not found."
      );

    }

    const expectedBucket =

      kind === "image"

        ? "product-images"

        : "certificates-of-analysis";

    const expectedPattern =

      kind === "image"

        ? IMAGE_PATH_PATTERN

        : COA_PATH_PATTERN;

    // Validate the database response.
    // Never use arbitrary browser-supplied file paths.

    if (

      data.bucket !== expectedBucket ||

      typeof data.storage_path !== "string" ||

      !expectedPattern.test(data.storage_path)

    ) {

      return respond(
        404,
        "Media not found."
      );

    }

    // Generate temporary access to approved media.

    const {
      data: signed,
      error: signingError,
    } = await supabase.storage

      .from(expectedBucket)

      .createSignedUrl(

        data.storage_path,

        SIGNED_URL_LIFETIME

      );

    if (

      signingError ||

      !signed?.signedUrl

    ) {

      return respond(
        404,
        "Media unavailable."
      );

    }

    const signedUrl =
      new URL(signed.signedUrl);

    const configuredUrl =
      new URL(url);

    // Prevent redirects to unexpected hosts.

    if (

      signedUrl.protocol !== "https:" ||

      signedUrl.origin !== configuredUrl.origin

    ) {

      return respond(
        503,
        "Media service unavailable."
      );

    }

    return NextResponse.redirect(

      signedUrl,

      {

        status: 307,

        headers: securityHeaders,

      }

    );

  } catch {

    return respond(
      503,
      "Media service unavailable."
    );

  }

}
