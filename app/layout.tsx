import type { Metadata } from "next";

import type { ReactNode } from "react";

import Header from "@/components/layout/Header";

import Footer from "@/components/layout/Footer";

import AgeVerification from "@/components/modals/AgeVerification";

import StorefrontShell from "@/components/layout/StorefrontShell";

import "./globals.css";


export const metadata: Metadata = {

  title: {

    default: "Pharmatide Labs",

    template: "%s | Pharmatide Labs",
  },

  description:
    "Pharmatide Labs official website.",

  applicationName:
    "Pharmatide Labs",

  robots: {

    index: false,

    follow: false,
  },
};


export default function RootLayout({

  children,

}: Readonly<{

  children: ReactNode;

}>) {

  return (

    <html lang="en">

      <body className="flex min-h-screen flex-col">

        <StorefrontShell

          header={<Header />}

          footer={<Footer />}

          ageVerification={<AgeVerification />}

        >

          {children}

        </StorefrontShell>

      </body>

    </html>
  );
}
