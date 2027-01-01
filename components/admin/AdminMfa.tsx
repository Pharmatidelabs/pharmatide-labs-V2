"use client";

import { useActionState } from "react";

import {

  enrollAdminMfa,

  verifyAdminMfa,

  adminSignOut,

} from "@/app/admin/actions";


interface Factor {

  id: string;

  name: string;
}


interface AdminMfaProps {

  factors: Factor[];

  enrollmentBlocked: boolean;
}


const buttonClass =

  "min-h-12 w-full rounded-xl " +

  "bg-[#7544ce] px-5 py-3 " +

  "font-semibold text-white " +

  "hover:bg-[#8755df] disabled:opacity-40";


export function AdminMfa({

  factors,

  enrollmentBlocked,

}: AdminMfaProps) {

  const [enrollment, enrollAction, enrolling] =

    useActionState(enrollAdminMfa, {});


  const [verificationError, verifyAction, verifying] =

    useActionState(verifyAdminMfa, null);


  const availableFactors =

    factors.length > 0

      ? factors

      : enrollment.factorId

        ? [

            {

              id: enrollment.factorId,

              name: "New authenticator",
            },
          ]

        : [];


  return (

    <section className="space-y-5 rounded-2xl border border-[#493064] bg-[#171021] p-6">

      <h2 className="text-2xl font-bold">

        Two-Factor Authentication

      </h2>


      <p className="text-sm leading-relaxed text-gray-400">

        Administrative access requires
        your password and a verified
        authenticator code.

      </p>


      {factors.length === 0 &&

        !enrollment.secret &&

        !enrollmentBlocked && (

          <form action={enrollAction}>

            <button

              type="submit"

              disabled={enrolling}

              className={buttonClass}

            >

              {enrolling

                ? "Preparing Authenticator..."

                : "Set Up Authenticator"}

            </button>

          </form>
        )}


      {enrollment.error && (

        <p role="alert" className="text-sm text-red-300">

          {enrollment.error}

        </p>

      )}


      {enrollment.secret && (

        <div className="space-y-4 rounded-xl border border-purple-700 bg-[#100c17] p-4">

          <h3 className="font-semibold">

            Authenticator Setup

          </h3>


          <p className="text-sm leading-relaxed text-gray-300">

            Open your authenticator app.
            Add a time-based account manually
            named Pharmatide Labs.

          </p>


          <p className="text-xs text-gray-400">

            PRIVATE SETUP KEY

          </p>


          <code className="block select-all break-all rounded-lg bg-black p-4 text-purple-200">

            {enrollment.secret}

          </code>


          <p className="text-xs text-red-300">

            Never share this key or include it
            in screenshots. Enter the generated
            six-digit code below.

          </p>

        </div>
      )}


      {enrollmentBlocked &&

        factors.length === 0 && (

          <p role="alert" className="text-sm text-red-300">

            A different verified authentication
            method exists. Contact the project
            administrator before changing MFA.

          </p>
        )}


      {availableFactors.length > 0 && (

        <form

          action={verifyAction}

          className="space-y-4"

        >

          <label className="block space-y-2">

            <span className="text-sm text-gray-300">

              Authenticator

            </span>


            <select

              name="factorId"

              className="min-h-12 w-full rounded-lg border border-[#493064] bg-[#100c17] px-4 text-white"

            >

              {availableFactors.map((factor) => (

                <option

                  key={factor.id}

                  value={factor.id}

                >

                  {factor.name}

                </option>

              ))}

            </select>

          </label>


          <label className="block space-y-2">

            <span className="text-sm text-gray-300">

              Six-digit security code

            </span>


            <input

              name="code"

              type="text"

              inputMode="numeric"

              autoComplete="one-time-code"

              pattern="[0-9]{6}"

              maxLength={6}

              required

              className="min-h-14 w-full rounded-xl border border-purple-700 bg-[#100c17] px-4 text-center text-2xl tracking-[0.4em] text-white"

            />

          </label>


          {verificationError && (

            <p role="alert" className="text-sm text-red-300">

              {verificationError}

            </p>

          )}


          <button

            type="submit"

            disabled={verifying}

            className={buttonClass}

          >

            {verifying

              ? "Verifying..."

              : "Verify and Continue"}

          </button>

        </form>

      )}


      <form action={adminSignOut}>

        <button

          type="submit"

          className="min-h-12 w-full rounded-xl border border-[#493064] px-5 py-3 text-sm text-gray-300"

        >

          Sign Out

        </button>

      </form>

    </section>
  );
}
