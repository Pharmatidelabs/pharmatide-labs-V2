
import type { ReactNode } from "react";

import AdminNavigation from "@/components/admin/AdminNavigation";

import { getAdminSession } from "@/lib/supabase/admin-server";

import "./admin-theme.css";

export const dynamic = "force-dynamic";


// =================================================
// PHARMATIDE LABS ADMIN LAYOUT
// =================================================

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {

  const session = await getAdminSession();


  // ===============================================
  // LOGIN AND MFA SCREENS
  //
  // Administrative navigation is not displayed
  // until authentication and MFA are verified.
  // ===============================================

  if (!session || !session.mfaVerified) {

    return (

      <div
        id="pl-admin"
        className="min-h-screen bg-[#09070d] text-gray-100"
      >

        {children}

      </div>

    );

  }


  // ===============================================
  // AUTHENTICATED ADMIN AREA
  // ===============================================

  return (

    <div
      id="pl-admin"
      className="min-h-screen bg-[#09070d] text-gray-100 lg:flex"
    >

      {/* RESPONSIVE ADMIN SIDEBAR */}

      <AdminNavigation
        role={session.role}
      />


      {/* ADMIN PAGE CONTENT */}

      <div className="min-w-0 flex-1">

        {children}

      </div>

    </div>

  );

}
