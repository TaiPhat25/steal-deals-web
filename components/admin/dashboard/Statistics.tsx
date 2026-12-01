"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { DashboardCard } from "@/components/dashboard/ui";
import type {
  AdminOrderStatisticsPeriod,
  AdminOrderStatisticsResponse,
} from "@/lib/api/dashboard-types";
import { getAdminOrderStatistics } from "@/lib/api/order";

const PERIOD_OPTIONS: Array<{
  value: AdminOrderStatisticsPeriod;
  label: string;
  note: string;
}> = [
  { value: "day", label: "Today", note: "Today" },
  { value: "month", label: "This month", note: "This month" },
  { value: "all", label: "All time", note: "All time" },
];

const money = (value: number) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(value);

const count = (value: number) => new Intl.NumberFormat("en").format(value);

export default function Statistics() {
  const { accessToken, isInitialized } = useAuth();
  const [period, setPeriod] = useState<AdminOrderStatisticsPeriod>("month");
  const [stats, setStats] = useState<AdminOrderStatisticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadVersion, setReloadVersion] = useState(0);

  useEffect(() => {
    if (!isInitialized) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      setLoading(true);
      setError("");

      if (!accessToken) {
        setError("An admin session is required to load order statistics.");
        setLoading(false);
        return;
      }

      void getAdminOrderStatistics(accessToken, period)
        .then((response) => {
          if (active) setStats(response);
        })
        .catch((caught) => {
          if (active) {
            setError(
              caught instanceof Error
                ? caught.message
                : "Unable to load order statistics.",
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
  }, [accessToken, isInitialized, period, reloadVersion]);

  const activePeriod =
    PERIOD_OPTIONS.find((option) => option.value === period) ??
    PERIOD_OPTIONS[1];
  const hasStats = stats !== null && stats.period === period;

  const kpiCards = [
    {
      label: "Confirmed order value",
      value: hasStats ? money(stats.confirmedOrderValue) : "—",
      note: activePeriod.note,
      background: "bg-accent-1/60",
    },
    {
      label: "Orders",
      value: hasStats ? count(stats.totalOrders) : "—",
      note: activePeriod.note,
      background: "bg-accent-2/60",
    },
    {
      label: "Active customers",
      value: hasStats ? count(stats.activeCustomers) : "—",
      note: activePeriod.note,
      background: "bg-accent-3/60",
    },
    {
      label: "Active stores",
      value: hasStats ? count(stats.activeStores) : "—",
      note: activePeriod.note,
      background: "bg-accent-5/60",
    },
  ] as const;

  const orderStatuses = [
    {
      label: "Pending",
      value: hasStats ? count(stats.statusCounts.pending) : "—",
      color: "bg-warning",
    },
    {
      label: "Confirmed",
      value: hasStats ? count(stats.statusCounts.confirmed) : "—",
      color: "bg-success",
    },
    {
      label: "No-show",
      value: hasStats ? count(stats.statusCounts.noShow) : "—",
      color: "bg-error",
    },
    {
      label: "Cancelled",
      value: hasStats ? count(stats.statusCounts.cancelled) : "—",
      color: "bg-gray-400",
    },
    {
      label: "Inventory reservation failed",
      value: hasStats
        ? count(stats.statusCounts.inventoryReservationFailed)
        : "—",
      color: "bg-error",
    },
    {
      label: "Payment failed",
      value: hasStats ? count(stats.statusCounts.paymentFailed) : "—",
      color: "bg-error",
    },
  ] as const;

  return (
    <div className="space-y-6">
      <section aria-labelledby="statistics-title" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="statistics-title" className="text-lg font-bold">
              Statistics
            </h2>
            <p className="mt-1 text-sm text-light-secondary-text">
              Live order totals from Order service for{" "}
              {activePeriod.note.toLowerCase()}.
            </p>
          </div>
          <div
            aria-label="Statistics period"
            className="flex w-fit rounded-full bg-gray-100 p-1"
            role="group"
          >
            {PERIOD_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={period === option.value}
                className={`h-8 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
                  period === option.value
                    ? "bg-primary text-white"
                    : "text-light-secondary-text hover:text-gray-900"
                }`}
                onClick={() => setPeriod(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl bg-error-alpha-16 px-4 py-3 text-sm text-error-dark sm:px-6"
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

        <div
          aria-busy={loading}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {kpiCards.map((card) => (
            <DashboardCard key={card.label} className={`${card.background} p-5`}>
              <p className="text-sm font-semibold text-light-secondary-text">
                {card.label}
              </p>
              <p className="mt-2 text-2xl font-bold">{card.value}</p>
              <p className="mt-2 text-xs text-light-secondary-text">
                {loading && !hasStats ? "Loading…" : card.note}
              </p>
            </DashboardCard>
          ))}
        </div>
      </section>

      <DashboardCard className="overflow-hidden">
        <div className="border-b border-gray-500/20 px-4 py-4 sm:px-6">
          <h2 className="text-lg font-bold">Order status</h2>
          <p className="mt-1 text-sm text-light-secondary-text">
            Order breakdown by status for {activePeriod.note.toLowerCase()}.
          </p>
        </div>
        <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3 xl:grid-cols-6">
          {orderStatuses.map((status) => (
            <div key={status.label} className="rounded-xl bg-gray-50 p-4">
              <div className="flex items-center gap-2">
                <span className={`size-2.5 shrink-0 rounded-full ${status.color}`} />
                <span className="text-sm text-light-secondary-text">
                  {status.label}
                </span>
              </div>
              <strong className="mt-2 block text-2xl">{status.value}</strong>
            </div>
          ))}
        </div>
      </DashboardCard>
    </div>
  );
}
