"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { DashboardDialog } from "@/components/dashboard/Dialog";
import {
  DashboardButton,
  DashboardCard,
  StatusBadge,
} from "@/components/dashboard/ui";
import type { OrderResponse } from "@/lib/api/dashboard-types";
import { listAdminOrders } from "@/lib/api/order";

const PAGE_SIZE = 5;
const money = (value: number) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(value);
const date = (value: string) =>
  new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(value));

function tone(status: string) {
  if (status === "Confirmed") return "success";
  if (status === "Pending") return "warning";
  if (status === "Cancelled") return "neutral";
  if (
    status === "NoShow" ||
    status === "InventoryReservationFailed" ||
    status === "PaymentFailed"
  ) {
    return "error";
  }
  return "neutral";
}

export default function RecentOrders() {
  const { accessToken, isInitialized } = useAuth();
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeOrder, setActiveOrder] = useState<OrderResponse | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);

  useEffect(() => {
    if (!isInitialized) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      setLoading(true);
      setError("");

      if (!accessToken) {
        setError("An admin session is required to load recent orders.");
        setLoading(false);
        return;
      }

      void listAdminOrders(accessToken, { page, pageSize: PAGE_SIZE })
        .then((result) => {
          if (!active) return;
          const computedPages = Math.max(
            1,
            result.totalPages ?? Math.ceil(result.totalCount / PAGE_SIZE),
          );
          if (page > computedPages) {
            setPage(computedPages);
            return;
          }
          setOrders(result.items);
          setTotalCount(result.totalCount);
          setTotalPages(computedPages);
        })
        .catch((caught) => {
          if (active) {
            setError(
              caught instanceof Error
                ? caught.message
                : "Unable to load recent orders.",
            );
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [accessToken, isInitialized, page, reloadVersion]);

  return (
    <>
      <DashboardCard className="w-full overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-gray-500/20 px-4 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-bold">Recent orders</h2>
            <p className="mt-1 text-sm text-light-secondary-text">
              {totalCount > 0
                ? `${totalCount} total orders across all stores.`
                : "Latest platform orders across all stores."}
            </p>
          </div>
        </div>
        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 bg-error-alpha-16 px-4 py-3 text-sm text-error-dark sm:px-6"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setReloadVersion((version) => version + 1)}
              className="shrink-0 font-semibold"
            >
              Retry
            </button>
          </div>
        )}
        {loading ? (
          <div
            className="px-4 py-10 text-center text-sm text-light-secondary-text"
            role="status"
          >
            Loading recent orders…
          </div>
        ) : orders.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-gray-500/20 bg-gray-100 text-left">
                    <th className="p-3 pl-5">No.</th>
                    <th className="p-3">Store snapshot</th>
                    <th className="p-3">Created</th>
                    <th className="p-3">Items</th>
                    <th className="p-3">Total</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 pr-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order, index) => (
                    <tr
                      key={order.id}
                      className="border-b border-gray-500/20 last:border-0 hover:bg-gray-50/50"
                    >
                      <td className="p-3 pl-5 text-light-secondary-text">
                        {(page - 1) * PAGE_SIZE + index + 1}
                      </td>
                      <td className="p-3">{order.storeNameSnapshot}</td>
                      <td className="p-3">{date(order.createdAt)}</td>
                      <td className="p-3">
                        {order.items.reduce(
                          (sum, item) => sum + item.quantity,
                          0,
                        )}
                      </td>
                      <td className="p-3">{money(order.totalAmount)}</td>
                      <td className="p-3">
                        <StatusBadge tone={tone(order.status)}>
                          {order.status}
                        </StatusBadge>
                      </td>
                      <td className="p-3 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => setActiveOrder(order)}
                          className="h-8 rounded-lg px-3 font-semibold text-primary hover:bg-primary-lighter"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-500/20 p-4 sm:px-6">
              <button
                type="button"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="size-8 rounded-full hover:bg-gray-100 disabled:opacity-40"
              >
                ‹
              </button>
              <span className="px-2 text-sm font-semibold leading-8">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={page >= totalPages}
                onClick={() =>
                  setPage((current) => Math.min(totalPages, current + 1))
                }
                className="size-8 rounded-full hover:bg-gray-100 disabled:opacity-40"
              >
                ›
              </button>
            </div>
          </>
        ) : (
          <div className="px-4 py-10 text-center text-sm text-light-secondary-text">
            No orders found yet.
          </div>
        )}
      </DashboardCard>
      {activeOrder && (
        <DashboardDialog
          title={`Order #${activeOrder.id.slice(-8)}`}
          onClose={() => setActiveOrder(null)}
        >
          <dl className="grid grid-cols-[120px_1fr] gap-3 p-5 text-sm sm:p-6">
            <dt className="text-light-secondary-text">Order ID</dt>
            <dd className="break-all font-mono text-xs">{activeOrder.id}</dd>
            <dt className="text-light-secondary-text">User ID</dt>
            <dd className="break-all font-mono text-xs">
              {activeOrder.userId}
            </dd>
            <dt className="text-light-secondary-text">Store ID</dt>
            <dd className="break-all font-mono text-xs">
              {activeOrder.storeId}
            </dd>
            <dt className="text-light-secondary-text">Store snapshot</dt>
            <dd>{activeOrder.storeNameSnapshot}</dd>
            <dt className="text-light-secondary-text">Customer</dt>
            <dd>{activeOrder.contactNameSnapshot}</dd>
            <dt className="text-light-secondary-text">Created</dt>
            <dd>{date(activeOrder.createdAt)}</dd>
            <dt className="text-light-secondary-text">Delivery</dt>
            <dd>{activeOrder.deliveryType}</dd>
            {activeOrder.pickupCode && (
              <>
                <dt className="text-light-secondary-text">Pickup code</dt>
                <dd className="font-mono font-semibold">
                  {activeOrder.pickupCode}
                </dd>
              </>
            )}
            <dt className="text-light-secondary-text">Total</dt>
            <dd>{money(activeOrder.totalAmount)}</dd>
            <dt className="text-light-secondary-text">Status</dt>
            <dd>
              <StatusBadge tone={tone(activeOrder.status)}>
                {activeOrder.status}
              </StatusBadge>
            </dd>
          </dl>
          <footer className="flex justify-end border-t border-gray-500/20 p-4 sm:px-6">
            <DashboardButton
              variant="secondary"
              onClick={() => setActiveOrder(null)}
            >
              Close
            </DashboardButton>
          </footer>
        </DashboardDialog>
      )}
    </>
  );
}
