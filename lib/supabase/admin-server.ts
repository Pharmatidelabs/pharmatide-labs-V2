import "server-only";

import { createServerClient } from "@supabase/ssr";

import { cookies } from "next/headers";


export async function createAdminClient() {

  const cookieStore = await cookies();

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL;

  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY;


  if (!url || !key) {

    throw new Error(
      "Administrative authentication unavailable."
    );
  }


  return createServerClient(url, key, {

    cookieOptions: {

      name: "pl-admin-auth",

      httpOnly: true,

      secure: process.env.NODE_ENV === "production",

      sameSite: "strict",

      path: "/admin",
    },


    cookies: {

      getAll() {

        return cookieStore.getAll();
      },


      setAll(cookiesToSet) {

        try {

          cookiesToSet.forEach(
            ({ name, value, options }) => {

              cookieStore.set(
                name,
                value,
                options
              );
            }
          );

        } catch {

          // Server Component cookie refresh
          // is handled by proxy.ts.
        }
      },
    },
  });
}


export async function getAdminSession() {

  const supabase =
    await createAdminClient();


  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();


  if (
    userError ||
    !user ||
    !user.email_confirmed_at
  ) {

    return null;
  }


  const {
    data: access,
    error: accessError,
  } = await supabase.rpc(
    "pl_admin_check"
  );


  if (
    accessError ||
    access?.authorized !== true ||
    (
      access.role !== "owner" &&
      access.role !== "admin"
    )
  ) {

    return null;
  }


  const {
    data: claims,
    error: claimsError,
  } = await supabase.auth.getClaims();


  if (
    claimsError ||
    !claims?.claims
  ) {

    return null;
  }


  return {

    supabase,

    user,

    role: access.role as "owner" | "admin",

    mfaVerified:
      claims.claims.aal === "aal2",
  };
}
