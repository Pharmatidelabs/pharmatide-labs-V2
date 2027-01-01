import { createServerClient } from "@supabase/ssr";

import {
  NextResponse,
  type NextRequest,
} from "next/server";

export async function proxy(
  request: NextRequest
) {

  let response = NextResponse.next({
    request,
  });

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL;

  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {

    return new NextResponse(

      "Authentication service unavailable.",

      {
        status: 503,

        headers: {
          "Cache-Control": "private, no-store",
          "X-Robots-Tag": "noindex, nofollow",
        },
      }

    );

  }

  const supabase = createServerClient(

    url,

    key,

    {
      cookieOptions: {

        name: "pl-admin-auth",

        httpOnly: true,

        secure:
          process.env.NODE_ENV === "production",

        sameSite: "strict",

        path: "/admin",

      },

      cookies: {

        getAll() {

          return request.cookies.getAll();

        },

        setAll(cookiesToSet) {

          cookiesToSet.forEach(
            ({ name, value }) => {

              request.cookies.set(name, value);

            }
          );

          response = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(
            ({ name, value, options }) => {

              response.cookies.set(
                name,
                value,
                options
              );

            }
          );

        },

      },

    }

  );

  // Refresh and verify administrative
  // authentication claims.

  await supabase.auth.getClaims();

  response.headers.set(
    "Cache-Control",
    "private, no-store, max-age=0"
  );

  response.headers.set(
    "X-Robots-Tag",
    "noindex, nofollow"
  );

  return response;

}

export const config = {

  matcher: [

    "/admin/:path*",

  ],

};
