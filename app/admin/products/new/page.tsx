
import type { Metadata } from "next";

import { redirect } from "next/navigation";

import { getAdminSession } from
  "@/lib/supabase/admin-server";

import CreateProductForm from
  "@/components/admin/CreateProductForm";


// =================================================
// PHARMATIDE LABS
// SECURE ADD PRODUCT PAGE
// =================================================

export const dynamic = "force-dynamic";


// =================================================
// PRIVATE ADMINISTRATIVE PAGE METADATA
// =================================================

export const metadata: Metadata = {

  title: "Add Product | Pharmatide Labs Admin",

  description:
    "Secure administrative product creation.",

  robots: {

    index: false,

    follow: false,

  },

};


// =================================================
// ADMINISTRATIVE PRODUCT CREATION PAGE
// =================================================

export default async function NewProductPage() {


  // ===============================================
  // 1. VERIFY AUTHENTICATED ADMINISTRATIVE SESSION
  // ===============================================

  const session = await getAdminSession();


  if (!session) {

    redirect("/admin/login");

  }


  // ===============================================
  // 2. REQUIRE OWNER AUTHORIZATION AND MFA
  //
  // Matches the existing administrative
  // product management authorization pattern.
  // ===============================================

  if (

    session.role !== "owner" ||

    !session.mfaVerified

  ) {

    redirect("/admin");

  }


  // ===============================================
  // 3. RENDER DARK MODE PRODUCT CREATION PAGE
  //
  // The existing admin layout supplies navigation.
  //
  // The server action and database independently
  // enforce owner authorization and MFA.
  // ===============================================

  return (

    <main className="min-w-0 bg-[#101014] text-[#F4F4F5] [color-scheme:dark]">

      <div className="mx-auto w-full max-w-[1440px] px-3 py-5 sm:px-6 sm:py-8">

        <CreateProductForm />

      </div>

    </main>

  );

}
