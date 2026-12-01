"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { DashboardDialog, DashboardToast, DialogActions } from "@/components/dashboard/Dialog";
import {
  DashboardButton,
  DashboardCard,
  StatusBadge,
} from "@/components/dashboard/ui";
import type { StoreReviewResponse } from "@/lib/api/dashboard-types";
import {
  deleteReview,
  listReportedReviews,
  unreportReview,
} from "@/lib/api/store";

const PAGE_SIZE = 10;

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(value));

function ratingTone(score: number) {
  if (score >= 4) return "success";
  if (score === 3) return "warning";
  return "error";
}

type PendingAction =
  | { kind: "dismiss"; review: StoreReviewResponse }
  | { kind: "delete"; review: StoreReviewResponse }
  | null;

export default function AdminReportedReviewsPage() {
  const { accessToken, isInitialized } = useAuth();
  const [page, setPage] = useState(1);
  const [reviews, setReviews] = useState<StoreReviewResponse[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadVersion, setReloadVersion] = useState(0);
  const [inspected, setInspected] = useState<StoreReviewResponse | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!isInitialized) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      setLoading(true);
      setError("");

      if (!accessToken) {
        setError("An admin session is required to load reported reviews.");
        setLoading(false);
        return;
      }

      void listReportedReviews(accessToken, page, PAGE_SIZE)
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
          setReviews(result.items);
          setTotalCount(result.totalCount);
          setTotalPages(computedPages);
        })
        .catch((caught) => {
          if (active) {
            setError(
              caught instanceof Error
                ? caught.message
                : "Unable to load reported reviews.",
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

  async function confirmAction() {
    if (!accessToken || !pendingAction) return;
    setSubmitting(true);
    setError("");
    const { kind, review } = pendingAction;

    try {
      if (kind === "dismiss") {
        // shortcut: unreporting resets IsReported to false without a dismissal flag, so users can re-report until a DB column is added.
        await unreportReview(accessToken, review.id);
        setToast(`Dismissed report on ${review.buyerName}'s review.`);
      } else {
        await deleteReview(accessToken, review.id);
        setToast(`Deleted ${review.buyerName}'s review.`);
      }

      setPendingAction(null);
      setInspected((current) => (current?.id === review.id ? null : current));

      if (reviews.length === 1 && page > 1) {
        setPage((current) => Math.max(1, current - 1));
      } else {
        setReloadVersion((version) => version + 1);
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : kind === "dismiss"
            ? "Unable to dismiss this review report."
            : "Unable to delete this review.",
      );
      setPendingAction(null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {toast && <DashboardToast key={toast}>{toast}</DashboardToast>}

      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-primary">
              Moderation queue
            </p>
            <h1 className="text-2xl font-bold">Reported Reviews</h1>
            <p className="mt-1 text-sm text-light-secondary-text">
              Inspect flagged customer reviews and either dismiss the report or
              permanently remove inappropriate content.
            </p>
          </div>
          <DashboardButton
            variant="secondary"
            disabled={loading}
            onClick={() => setReloadVersion((version) => version + 1)}
          >
            {loading ? "Refreshing…" : "Refresh"}
          </DashboardButton>
        </div>

        <DashboardCard className="overflow-hidden">
          <div className="flex items-center justify-between gap-4 border-b border-gray-500/20 px-4 py-4 sm:px-6">
            <div>
              <h2 className="text-lg font-bold">Flagged reviews</h2>
              <p className="mt-1 text-sm text-light-secondary-text">
                {totalCount === 1
                  ? "1 review waiting for moderation."
                  : `${totalCount} reviews waiting for moderation.`}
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
              Loading reported reviews…
            </div>
          ) : reviews.length ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-y border-gray-500/20 bg-gray-100 text-left">
                      <th className="p-3 pl-5">Store & Bag</th>
                      <th className="p-3">Buyer</th>
                      <th className="p-3">Rating</th>
                      <th className="p-3">Review</th>
                      <th className="p-3">Created</th>
                      <th className="p-3 pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reviews.map((review) => (
                      <tr
                        key={review.id}
                        className="border-b border-gray-500/20 align-top last:border-0 hover:bg-gray-50/50"
                      >
                        <td className="p-3 pl-5">
                          <p className="font-semibold text-gray-900">
                            {review.storeName ?? review.storeId}
                          </p>
                          <p className="mt-0.5 text-xs text-light-secondary-text">
                            {review.bagName ?? "Surprise bag"}
                          </p>
                        </td>
                        <td className="p-3">
                          <p className="font-medium text-gray-900">
                            {review.buyerName}
                          </p>
                        </td>
                        <td className="p-3">
                          <StatusBadge tone={ratingTone(review.ratingScore)}>
                            ★ {review.ratingScore}/5
                          </StatusBadge>
                        </td>
                        <td className="max-w-md p-3">
                          <p className="line-clamp-2 text-gray-800">
                            {review.comment?.trim() || "No written comment."}
                          </p>
                          {review.storeReply && (
                            <p className="mt-1 line-clamp-1 text-xs text-light-secondary-text">
                              Seller reply: {review.storeReply}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap p-3 text-light-secondary-text">
                          {formatDate(review.createdAt)}
                        </td>
                        <td className="p-3 pr-5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setInspected(review)}
                              className="h-8 rounded-lg px-2.5 font-semibold text-primary hover:bg-primary-lighter"
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingAction({ kind: "dismiss", review })
                              }
                              className="h-8 rounded-lg px-2.5 font-semibold text-gray-700 hover:bg-gray-100"
                            >
                              Dismiss
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingAction({ kind: "delete", review })
                              }
                              className="h-8 rounded-lg px-2.5 font-semibold text-error-dark hover:bg-error-alpha-16"
                            >
                              Delete
                            </button>
                          </div>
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
              No reported reviews waiting for moderation.
            </div>
          )}
        </DashboardCard>
      </div>

      {inspected && (
        <DashboardDialog
          title="Reported review details"
          onClose={() => setInspected(null)}
        >
          <div className="space-y-4 p-5 text-sm sm:p-6">
            <dl className="grid grid-cols-[110px_1fr] gap-2.5">
              <dt className="text-light-secondary-text">Store</dt>
              <dd className="font-semibold">
                {inspected.storeName ?? inspected.storeId}
              </dd>
              <dt className="text-light-secondary-text">Bag</dt>
              <dd>{inspected.bagName ?? inspected.bagId}</dd>
              <dt className="text-light-secondary-text">Buyer</dt>
              <dd>{inspected.buyerName}</dd>
              <dt className="text-light-secondary-text">Rating</dt>
              <dd>
                <StatusBadge tone={ratingTone(inspected.ratingScore)}>
                  ★ {inspected.ratingScore}/5
                </StatusBadge>
              </dd>
              <dt className="text-light-secondary-text">Created</dt>
              <dd>{formatDate(inspected.createdAt)}</dd>
              <dt className="text-light-secondary-text">Order ID</dt>
              <dd className="break-all font-mono text-xs">
                {inspected.orderId}
              </dd>
            </dl>
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-light-secondary-text">
                Buyer comment
              </p>
              <p className="mt-1 whitespace-pre-wrap text-gray-900">
                {inspected.comment?.trim() || "No written comment."}
              </p>
            </div>
            {inspected.storeReply && (
              <div className="rounded-xl border border-gray-500/20 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-light-secondary-text">
                  Seller reply
                </p>
                <p className="mt-1 whitespace-pre-wrap text-gray-800">
                  {inspected.storeReply}
                </p>
              </div>
            )}
          </div>
          <footer className="flex flex-wrap justify-end gap-2 border-t border-gray-500/20 px-5 py-4 sm:px-6">
            <DashboardButton
              variant="secondary"
              onClick={() => setInspected(null)}
            >
              Close
            </DashboardButton>
            <DashboardButton
              variant="secondary"
              onClick={() =>
                setPendingAction({ kind: "dismiss", review: inspected })
              }
            >
              Dismiss report
            </DashboardButton>
            <DashboardButton
              variant="danger"
              onClick={() =>
                setPendingAction({ kind: "delete", review: inspected })
              }
            >
              Delete review
            </DashboardButton>
          </footer>
        </DashboardDialog>
      )}

      {pendingAction && (
        <DashboardDialog
          title={
            pendingAction.kind === "dismiss"
              ? "Dismiss review report?"
              : "Delete reported review?"
          }
          onClose={() => {
            if (!submitting) setPendingAction(null);
          }}
        >
          <div className="space-y-2 p-5 text-sm text-light-secondary-text sm:p-6">
            {pendingAction.kind === "dismiss" ? (
              <p>
                This clears the report flag on{" "}
                <strong className="text-gray-900">
                  {pendingAction.review.buyerName}
                </strong>
                &apos;s review and keeps it visible on the storefront.
              </p>
            ) : (
              <p>
                This permanently deletes{" "}
                <strong className="text-gray-900">
                  {pendingAction.review.buyerName}
                </strong>
                &apos;s review and recalculates the store&apos;s rating.
              </p>
            )}
          </div>
          <DialogActions
            onCancel={() => {
              if (!submitting) setPendingAction(null);
            }}
          >
            <DashboardButton
              variant={
                pendingAction.kind === "delete" ? "danger" : "primary"
              }
              disabled={submitting}
              onClick={() => void confirmAction()}
            >
              {submitting
                ? "Processing…"
                : pendingAction.kind === "dismiss"
                  ? "Dismiss report"
                  : "Delete review"}
            </DashboardButton>
          </DialogActions>
        </DashboardDialog>
      )}
    </>
  );
}
