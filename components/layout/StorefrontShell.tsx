"use client";

import type { ReactNode } from "react";

import { usePathname } from "next/navigation";


interface StorefrontShellProps {

  children: ReactNode;

  header: ReactNode;

  footer: ReactNode;

  ageVerification: ReactNode;
}


export default function StorefrontShell({

  children,

  header,

  footer,

  ageVerification,

}: StorefrontShellProps) {

  const pathname = usePathname();


  const isAdmin =

    pathname === "/admin" ||

    pathname.startsWith("/admin/");


  if (isAdmin) {

    return (

      <div className="flex-1 bg-[#09070d]">

        {children}

      </div>
    );
  }


  return (

    <>

      {header}


      <div className="flex-1">

        {children}

      </div>


      {footer}


      {ageVerification}

    </>
  );
}
