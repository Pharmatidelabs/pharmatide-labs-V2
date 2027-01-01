import type { Metadata } from "next";

import Link from "next/link";

import { redirect } from "next/navigation";

import {

  ClipboardList,

  ShieldCheck,

  ArrowLeft,

  Clock,

} from "lucide-react";

import {

  getAdminSession,

} from "@/lib/supabase/admin-server";


export const dynamic = "force-dynamic";


export const metadata: Metadata = {

  title: "Administrative Audit Log",

  robots: {

    index: false,

    follow: false,
  },
};


interface AuditEvent {

  event_id: string;

  occurred_at: string;

  action: string;

  actor_user_id: string | null;

  target_type: string;

  target_id: string;

  before_state: Record<string, unknown> | null;

  after_state: Record<string, unknown> | null;
}


function formatAction(action: string) {

  const labels: Record<string, string> = {

    administrator_registered:
      "Administrator Registered",

    administrator_updated:
      "Administrator Permissions Updated",

    administrator_removed:
      "Administrator Removed",
  };


  return labels[action] ?? action;
}


function formatDate(value: string) {

  const date = new Date(value);


  if (Number.isNaN(date.getTime())) {

    return "Timestamp unavailable";
  }


  return new Intl.DateTimeFormat(

    "en-US",

    {

      dateStyle: "medium",

      timeStyle: "medium",

      timeZone: "America/New_York",
    }

  ).format(date);
}


export default async function AdminAuditPage() {

  const session =

    await getAdminSession();


  if (!session) {

    redirect("/admin/login");
  }


  if (!session.mfaVerified) {

    redirect("/admin");
  }


  const { data, error } =

    await session.supabase.rpc(

      "pl_admin_get_audit_log"
    );


  const available =

    !error &&

    data?.success === true &&

    Array.isArray(data.events);


  const events: AuditEvent[] =

    available

      ? data.events

      : [];


  return (

    <main className="
      min-h-screen bg-[#09070d]
      px-4 py-8 text-white sm:px-8
    ">

      <div className="
        mx-auto max-w-6xl space-y-6
      ">


        {/* PAGE HEADER */}

        <Link

          href="/admin"

          className="
            inline-flex items-center
            gap-2 text-sm text-purple-300
            hover:text-purple-200
          "

        >

          <ArrowLeft size={16} />

          Dashboard

        </Link>


        <header className="space-y-3">

          <p className="
            text-sm font-semibold
            text-purple-400
          ">

            PHARMATIDE LABS ADMINISTRATION

          </p>


          <div className="
            flex items-center gap-3
          ">

            <ClipboardList

              size={30}

              className="text-purple-400"

            />


            <h1 className="text-3xl font-bold">

              Audit Log

            </h1>

          </div>


          <p className="
            max-w-2xl text-sm
            leading-relaxed text-gray-400
          ">

            Review recorded administrative
            permission changes and their
            associated timestamps.

          </p>

        </header>


        {/* DATA RETRIEVAL STATUS */}

        {!available ? (

          <section className="
            space-y-3 rounded-xl border
            border-red-900
            bg-red-950/20 p-5
          ">

            <h2 className="font-semibold text-red-300">

              Audit records unavailable

            </h2>


            <p className="text-sm text-gray-400">

              The audit log could not be retrieved.
              Refresh the page or verify the
              database configuration.

            </p>

          </section>

        ) : (

          <>


            {/* SECURITY SUMMARY */}

            <section className="
              flex flex-wrap items-center
              justify-between gap-4
              rounded-2xl border
              border-[#493064]
              bg-[#171021] p-5
            ">

              <div className="space-y-2">

                <div className="
                  flex items-center gap-2
                  text-sm text-green-300
                ">

                  <ShieldCheck size={18} />

                  Protected audit records

                </div>


                <p className="text-xs text-gray-400">

                  Read-only administrative access

                </p>

              </div>


              <div className="text-right">

                <p className="text-3xl font-bold">

                  {events.length}

                </p>


                <p className="text-xs text-gray-400">

                  Records displayed

                </p>

              </div>

            </section>


            {/* EMPTY STATE */}

            {events.length === 0 ? (

              <section className="
                space-y-4 rounded-2xl
                border border-[#493064]
                bg-[#171021] p-8
                text-center
              ">

                <Clock

                  size={46}

                  strokeWidth={1.2}

                  className="mx-auto text-purple-400"

                />


                <h2 className="text-xl font-semibold">

                  No audit events recorded

                </h2>


                <p className="
                  mx-auto max-w-md
                  text-sm leading-relaxed
                  text-gray-400
                ">

                  Administrative permission changes
                  made after audit logging was
                  installed will appear here.

                </p>

              </section>

            ) : (

              <section className="space-y-4">

                {events.map((event) => (

                  <article

                    key={event.event_id}

                    className="
                      space-y-4 rounded-xl
                      border border-[#493064]
                      bg-[#171021] p-5
                    "

                  >

                    <div className="
                      flex flex-wrap
                      items-start
                      justify-between gap-3
                    ">

                      <h2 className="font-semibold">

                        {formatAction(event.action)}

                      </h2>


                      <time

                        dateTime={event.occurred_at}

                        className="text-xs text-gray-400"

                      >

                        {formatDate(event.occurred_at)}

                        {" "}ET

                      </time>

                    </div>


                    <div className="
                      space-y-2 text-sm text-gray-400
                    ">

                      <p className="break-all">

                        Target: {event.target_type}

                        {" · "}

                        {event.target_id}

                      </p>


                      <p className="break-all">

                        Actor: {

                          event.actor_user_id ??

                          "No authenticated user recorded"

                        }

                      </p>

                    </div>


                    <details className="
                      rounded-lg border
                      border-[#30233e]
                      p-3
                    ">

                      <summary className="
                        cursor-pointer text-sm
                        text-purple-300
                      ">

                        View recorded changes

                      </summary>


                      <div className="
                        mt-4 grid gap-3
                        md:grid-cols-2
                      ">

                        <div>

                          <p className="
                            mb-2 text-xs text-gray-400
                          ">

                            Before

                          </p>


                          <pre className="
                            overflow-auto
                            whitespace-pre-wrap
                            break-all rounded-lg
                            bg-[#100c17] p-3
                            text-xs text-gray-300
                          ">

                            {

                              JSON.stringify(

                                event.before_state,

                                null,

                                2
                              )

                            }

                          </pre>

                        </div>


                        <div>

                          <p className="
                            mb-2 text-xs text-gray-400
                          ">

                            After

                          </p>


                          <pre className="
                            overflow-auto
                            whitespace-pre-wrap
                            break-all rounded-lg
                            bg-[#100c17] p-3
                            text-xs text-gray-300
                          ">

                            {

                              JSON.stringify(

                                event.after_state,

                                null,

                                2
                              )

                            }

                          </pre>

                        </div>

                      </div>

                    </details>

                  </article>

                ))}

              </section>

            )}


            <p className="
              text-xs leading-relaxed
              text-gray-500
            ">

              Displays up to 100 recent recorded
              events. Timestamps are shown in
              Eastern Time. Historical activity
              before audit installation is not
              reconstructed.

            </p>

          </>

        )}

      </div>

    </main>
  );
}
