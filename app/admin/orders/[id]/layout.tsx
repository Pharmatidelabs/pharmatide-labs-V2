
import type { ReactNode } from "react";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/supabase/admin-server";
import OrderManagementPanel from "@/components/admin/OrderManagementPanel";

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const REFERENCE_PATTERN =
  /^PL-(?:[A-F0-9]{32}|[1-9][0-9]{3,18})$/;

interface ManagementData {
  order_id: string;
  order_reference: string;
  order_status: string;
  payment_status: string;
  payment_declared_at: string | null;
  archived_at: string | null;
  can_delete: boolean;
}

function nullableDate(value: unknown) {
  return value === null ||
    (
      typeof value === "string" &&
      Number.isFinite(Date.parse(value))
    );
}

function validManagement(
  value: unknown,
  orderId: string
): value is ManagementData {
  if (!value || typeof value !== "object") return false;

  const data = value as Record<string, unknown>;

  return (
    data.order_id === orderId &&
    typeof data.order_reference === "string" &&
    REFERENCE_PATTERN.test(data.order_reference) &&
    typeof data.order_status === "string" &&
    typeof data.payment_status === "string" &&
    ["unpaid", "paid", "failed", "refunded"]
      .includes(data.payment_status) &&
    nullableDate(data.payment_declared_at) &&
    nullableDate(data.archived_at) &&
    typeof data.can_delete === "boolean"
  );
}

export default async function OrderDetailsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const orderId = id.toLowerCase();

  if (!UUID_PATTERN.test(orderId)) return children;

  const session = await getAdminSession();

  if (!session) redirect("/admin/login");

  if (session.role !== "owner" || !session.mfaVerified) {
    redirect("/admin");
  }

  let management: ManagementData | null = null;
  let managementError = "";

  try {
    const { data, error } = await session.supabase.rpc(
      "pl_admin_get_order_management",
      { p_order_id: orderId }
    );

    if (error) {
      console.error(
        "[OrderManagement] RPC failed:",
        error.code
      );

      managementError =
        `Order management request failed (${error.code || "RPC_ERROR"}).`;

    } else if (!data) {
      managementError = "Order management returned no order.";

    } else if (!validManagement(data, orderId)) {
      managementError =
        "Order management returned an unexpected response format.";

    } else {
      management = data;
    }

  } catch {
    managementError =
      "Unable to connect to the order management service.";
  }

  async function manageOrderAction(
    _previous: { message: string },
    formData: FormData
  ): Promise<{ message: string }> {
    "use server";

    const operation = formData.get("operation");

    if (operation !== "archive" && operation !== "delete") {
      return { message: "Invalid order action." };
    }

    if (formData.get("confirm_no_payment") !== "yes") {
      return {
        message: "Confirm that no payment was received.",
      };
    }

    try {
      const owner = await getAdminSession();

      if (
        !owner ||
        owner.role !== "owner" ||
        !owner.mfaVerified
      ) {
        return {
          message: "Verified owner authorization is required.",
        };
      }

      const { data, error } = await owner.supabase.rpc(
        "pl_admin_get_order_management",
        { p_order_id: orderId }
      );

      if (
        error ||
        !validManagement(data, orderId) ||
        !data.can_delete
      ) {
        return {
          message: "This order is unavailable or cannot be removed.",
        };
      }

      let result;

      if (operation === "delete") {
        const reference = formData.get("confirm_reference");

        if (
          typeof reference !== "string" ||
          reference.trim() !== data.order_reference
        ) {
          return {
            message: "The entered order number does not match.",
          };
        }

        result = await owner.supabase.rpc(
          "pl_admin_delete_unpaid_order",
          {
            p_order_id: orderId,
            p_confirm_order_reference: reference.trim(),
            p_confirm_no_payment: true,
          }
        );

      } else {
        const reason = formData.get("reason");

        if (
          typeof reason !== "string" ||
          reason.trim().length < 1 ||
          reason.trim().length > 1000
        ) {
          return {
            message: "Enter a valid cancellation reason.",
          };
        }

        result = await owner.supabase.rpc(
          "pl_admin_archive_unpaid_order",
          {
            p_order_id: orderId,
            p_reason: reason.trim(),
            p_confirm_no_payment: true,
          }
        );
      }

      if (result.error) {
        console.error(
          "[OrderManagement] Action failed:",
          result.error.code
        );

        if (
          result.error.message === "ORDER_DEPENDENCY_REVIEW_REQUIRED"
        ) {
          return {
            message: "Related database records require review before this order can be deleted.",
          };
        }

        return {
          message: "Unable to remove this order. Verify its payment and inventory status.",
        };
      }

      if (result.data?.success !== true) {
        return {
          message: "The order action could not be confirmed.",
        };
      }

    } catch {
      return {
        message: "Unable to complete the order action. Refresh the Orders page before retrying.",
      };
    }

    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${orderId}`);
    revalidatePath("/admin/customers", "layout");
    revalidatePath("/admin");

    redirect("/admin/orders");
  }

  return (
    <>
      <div className="mx-auto w-full max-w-[1500px] px-3 pt-5 sm:px-6">
        {management ? (
          <OrderManagementPanel
            orderReference={management.order_reference}
            paymentStatus={management.payment_status}
            paymentDeclaredAt={management.payment_declared_at}
            archivedAt={management.archived_at}
            canDelete={management.can_delete}
            manageOrderAction={manageOrderAction}
          />
        ) : (
          <section
            role="alert"
            className="space-y-2 rounded-xl border border-amber-800 bg-[#352a16] p-4"
          >
            <h2 className="font-semibold text-amber-200">
              Order Management
            </h2>

            <p className="text-sm text-amber-100">
              {managementError || "Order management is unavailable."}
            </p>

            <p className="text-xs text-gray-400">
              Diagnostic: C011.9E.2
            </p>

            <a
              href={`/admin/orders/${orderId}`}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-purple-300"
            >
              Refresh Order Management
            </a>
          </section>
        )}
      </div>

      {children}
    </>
  );
}
