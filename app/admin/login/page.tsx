import type { Metadata } from "next";

import Image from "next/image";

import { redirect } from "next/navigation";

import { ShieldCheck } from "lucide-react";

import { adminSignIn } from "@/app/admin/actions";

import { getAdminSession } from "@/lib/supabase/admin-server";


export const dynamic = "force-dynamic";


export const metadata: Metadata = {

  title: "Administrator Sign In",

  robots: {

    index: false,

    follow: false,
  },
};


export default async function AdminLoginPage({

  searchParams,

}: {

  searchParams: Promise<{

    error?: string;
  }>;

}) {

  const session =
    await getAdminSession();


  if (session) {

    redirect("/admin");
  }


  const params = await searchParams;


  return (

    <main className="flex min-h-[650px] items-center justify-center bg-[#09070d] px-5 py-12 text-white">

      <section className="w-full max-w-[440px] overflow-hidden rounded-2xl border border-[#493064] bg-[#171021]">

        <div className="bg-white px-8 py-7">

          <Image

            src="/images/branding/pharmatide-logo.png"

            alt="Pharmatide Labs"

            width={330}

            height={78}

            className="mx-auto h-auto w-[250px]"

          />

        </div>


        <div className="space-y-6 p-6 sm:p-8">

          <ShieldCheck

            size={44}

            strokeWidth={1.5}

            className="mx-auto text-purple-400"

          />


          <div className="space-y-2 text-center">

            <h1 className="text-2xl font-bold">

              Administrator Sign In

            </h1>


            <p className="text-sm text-gray-400">

              Authorized business personnel only.

            </p>

          </div>


          {params.error && (

            <p role="alert" className="rounded-xl border border-red-900 bg-red-950/30 p-3 text-sm text-red-300">

              Unable to sign in.
              Verify your administrator credentials.

            </p>

          )}


          <form

            action={adminSignIn}

            className="space-y-5"

          >

            <label className="block space-y-2">

              <span className="text-sm text-gray-300">

                Email Address

              </span>


              <input

                type="email"

                name="email"

                autoComplete="username"

                maxLength={254}

                required

                className="min-h-12 w-full rounded-lg border border-[#493064] bg-[#100c17] px-4 text-white"

              />

            </label>


            <label className="block space-y-2">

              <span className="text-sm text-gray-300">

                Password

              </span>


              <input

                type="password"

                name="password"

                autoComplete="current-password"

                maxLength={1024}

                required

                className="min-h-12 w-full rounded-lg border border-[#493064] bg-[#100c17] px-4 text-white"

              />

            </label>


            <button

              type="submit"

              className="min-h-12 w-full rounded-xl bg-[#7544ce] px-5 py-3 font-semibold hover:bg-[#8755df]"

            >

              Sign In

            </button>

          </form>


          <p className="text-center text-xs leading-relaxed text-gray-500">

            This portal is exclusively for
            administrative personnel.
            Customers do not require accounts.

          </p>

        </div>

      </section>

    </main>
  );
}
