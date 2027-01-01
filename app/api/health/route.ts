
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const headers = {
    "Cache-Control": "no-store",
  };

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL;

  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    return NextResponse.json(
      {
        status: "error",
        database: "configuration_missing",
      },
      {
        status: 503,
        headers,
      }
    );
  }

  try {
    const supabase = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data, error } = await supabase.rpc(
      "pl_connection_check"
    );

    if (error || data !== true) {
      console.error(
        "Database connection check failed:",
        error?.code ?? "unexpected_response"
      );

      return NextResponse.json(
        {
          status: "error",
          database: "connection_failed",
        },
        {
          status: 503,
          headers,
        }
      );
    }

    return NextResponse.json(
      {
        status: "ok",
        application: "Pharmatide Labs",
        database: "connected",
      },
      {
        status: 200,
        headers,
      }
    );
  } catch {
    return NextResponse.json(
      {
        status: "error",
        database: "connection_failed",
      },
      {
        status: 503,
        headers,
      }
    );
  }
}
