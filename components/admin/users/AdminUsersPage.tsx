"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import UserDrawer from "@/components/admin/users/UserDrawer";
import DeleteUserDialog from "@/components/admin/users/DeleteUserDialog";
import { Avatar, DashboardButton, DashboardCard, StatusBadge } from "@/components/dashboard/ui";
import { deleteAdmin, deleteAdminUser, listAdmins, listAdminUsers } from "@/lib/api/admin";
import {
  deleteDemoAdminUser,
  DEMO_CURRENT_ADMIN_ID,
  isApiUnavailable,
  listDemoAdminUsers,
} from "@/lib/api/admin-demo";
import { ApiClientError } from "@/lib/api/client";
import type {
  AccountRole,
  AdminRole,
  PagedResult,
  UserRole,
  UserSummary,
} from "@/lib/api/admin-types";

const USER_ROLES: UserRole[] = ["Customer", "Seller"];
const ADMIN_ROLES: AdminRole[] = ["Admin", "SuperAdmin"];
const PAGE_SIZES = [10, 20, 50] as const;

type AdminUsersPageProps = {
  adminAccounts?: boolean;
  basePath?: string;
  baseQuery?: string;
  fixedRole?: UserRole;
  title?: string;
};

function positiveInteger(value: string | null, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function roleClass(role: string) {
  if (role === "Admin" || role === "SuperAdmin") return "bg-error-alpha-16 text-error-dark";
  if (role === "Seller") return "bg-warning-alpha-16 text-warning-dark";
  return "bg-success-alpha-16 text-success-dark";
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function loadErrorMessage(error: unknown, adminAccounts: boolean) {
  if (error instanceof ApiClientError) {
    if (error.status === 401) return `Your ${adminAccounts ? "admin " : ""}access token is missing or expired.`;
    if (error.status === 403) return `Your account no longer has permission to manage ${adminAccounts ? "admins" : "users"}.`;
    return error.message;
  }
  return `Unable to load ${adminAccounts ? "admins" : "users"}. Check that Identity Service is available and try again.`;
}

export default function AdminUsersPage({
  adminAccounts = false,
  basePath = "/admin/buyers",
  baseQuery = "",
  fixedRole,
  title = "User accounts",
}: AdminUsersPageProps = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryString = searchParams.toString();
  const { accessToken, getCurrentUser, isInitialized } = useAuth();
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const lastActionRef = useRef<HTMLButtonElement | null>(null);
  const [result, setResult] = useState<PagedResult<UserSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [searchInput, setSearchInput] = useState(searchParams.get("search") ?? "");
  const [drawer, setDrawer] = useState<{ mode: "create" | "edit"; userId?: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [currentAdminId, setCurrentAdminId] = useState("");
  const [demoMode, setDemoMode] = useState(false);
  const effectiveCurrentAdminId = demoMode ? DEMO_CURRENT_ADMIN_ID : currentAdminId;
  const roles: AccountRole[] = adminAccounts ? ADMIN_ROLES : USER_ROLES;
  const accountLabel = adminAccounts ? "admin" : "user";

  const search = searchParams.get("search")?.trim() ?? "";
  const rawRole = searchParams.get("role");
  const role = fixedRole ?? (roles.includes(rawRole as AccountRole) ? (rawRole as AccountRole) : "");
  const rawStatus = searchParams.get("status");
  const status = rawStatus === "active" || rawStatus === "inactive" ? rawStatus : "";
  const page = positiveInteger(searchParams.get("page"), 1);
  const rawPageSize = positiveInteger(searchParams.get("pageSize"), 10);
  const pageSize = PAGE_SIZES.includes(rawPageSize as (typeof PAGE_SIZES)[number])
    ? (rawPageSize as (typeof PAGE_SIZES)[number])
    : 10;

  const updateQuery = useCallback(
    (updates: Record<string, string | number | null>) => {
      const params = new URLSearchParams(queryString);
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "" || value === 1 && key === "page") {
          params.delete(key);
        } else {
          params.set(key, String(value));
        }
      }
      const next = params.toString();
      router.replace(next ? `${basePath}?${next}` : basePath, { scroll: false });
    },
    [basePath, queryString, router],
  );

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setSearchInput(searchParams.get("search") ?? "");
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [queryString, searchParams]);

  useEffect(() => {
    if (searchInput.trim() === search) return;
    const timeout = window.setTimeout(() => {
      updateQuery({ search: searchInput.trim() || null, page: null });
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [search, searchInput, updateQuery]);

  useEffect(() => {
    if (!isInitialized) return;
    if (demoMode || !accessToken) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      void getCurrentUser()
        .then((user) => {
          if (active) setCurrentAdminId(user.userId ?? "");
        })
        .catch(() => {
          if (active) setCurrentAdminId("");
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [accessToken, demoMode, getCurrentUser, isInitialized]);

  useEffect(() => {
    if (!isInitialized) return;
    let active = true;
    const apiQuery = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    if (search) apiQuery.set("searchTerm", search);
    if (role) apiQuery.set("role", role);
    if (status) apiQuery.set("accountStatus", status);
    const demoQuery = new URLSearchParams(apiQuery);
    if (adminAccounts) demoQuery.set("accountType", "admin");

    const timeout = window.setTimeout(() => {
      setLoading(true);
      setLoadError(null);
      const acceptResult = (data: PagedResult<UserSummary>) => {
        if (data.totalPages > 0 && page > data.totalPages) {
          updateQuery({ page: data.totalPages });
          return;
        }
        setResult(data);
      };
      if (demoMode) {
        acceptResult(listDemoAdminUsers(demoQuery));
        setLoading(false);
        return;
      }
      void (adminAccounts ? listAdmins : listAdminUsers)(accessToken ?? "", apiQuery)
      .then((data) => {
        if (!active) return;
        acceptResult(data);
      })
      .catch((error) => {
        if (!active) return;
        if (isApiUnavailable(error)) {
          setDemoMode(true);
          acceptResult(listDemoAdminUsers(demoQuery));
        } else {
          setLoadError(loadErrorMessage(error, adminAccounts));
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
  }, [accessToken, adminAccounts, demoMode, isInitialized, page, pageSize, reloadVersion, role, search, status, updateQuery]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const clearHref = baseQuery ? `${basePath}?${baseQuery}` : basePath;
  const hasFilters = Boolean(search || !fixedRole && role || status);
  const currentPage = result?.page ?? page;
  const totalPages = result?.totalPages ?? 0;
  const rangeLabel = useMemo(() => {
    if (!result || result.totalCount === 0) return `0 ${accountLabel}s`;
    const start = (result.page - 1) * result.pageSize + 1;
    const end = Math.min(result.page * result.pageSize, result.totalCount);
    return `${start}–${end} of ${result.totalCount} ${accountLabel}s`;
  }, [accountLabel, result]);

  function restoreActionFocus() {
    window.setTimeout(() => lastActionRef.current?.focus(), 0);
  }

  function openCreate() {
    lastActionRef.current = createButtonRef.current;
    setDrawer({ mode: "create" });
  }

  function openEdit(user: UserSummary, button: HTMLButtonElement) {
    lastActionRef.current = button;
    setDrawer({ mode: "edit", userId: user.id });
  }

  const closeDrawer = useCallback(() => {
    setDrawer(null);
    restoreActionFocus();
  }, []);

  function handleSaved(message: string) {
    setDrawer(null);
    setToast(message);
    setReloadVersion((version) => version + 1);
    restoreActionFocus();
  }

  function askDelete(user: UserSummary, button: HTMLButtonElement) {
    lastActionRef.current = button;
    setDeleteError(null);
    setDeleteTarget(user);
  }

  const cancelDelete = useCallback(() => {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
    restoreActionFocus();
  }, [deleting]);

  async function confirmDelete() {
    if (!deleteTarget || deleteTarget.id === effectiveCurrentAdminId || !demoMode && !accessToken) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      if (demoMode) {
        deleteDemoAdminUser(deleteTarget.id);
      } else {
        await (adminAccounts ? deleteAdmin : deleteAdminUser)(accessToken!, deleteTarget.id);
      }
      setToast(`${deleteTarget.fullName} was deleted.`);
      setDeleteTarget(null);
      if ((result?.items.length ?? 0) === 1 && page > 1) {
        updateQuery({ page: page - 1 });
      } else {
        setReloadVersion((version) => version + 1);
      }
      restoreActionFocus();
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : `Unable to delete this ${accountLabel}.`,
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      {toast && (
        <div className="fixed top-20 right-4 z-50 rounded-xl bg-primary-darker text-white px-4 py-3 shadow-lg text-sm font-semibold max-w-sm" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      <DashboardCard className="w-full overflow-hidden">
        <div className="p-4 sm:p-6 pb-4">
          <div className="flex items-center justify-between gap-4 mb-4 sm:mb-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-primary mb-1">Identity Service</p>
              <h1 className="text-xl font-bold text-light-primary-text">{title}</h1>
            </div>
            <DashboardButton
              ref={createButtonRef}
              onClick={openCreate}
            >
              <span className="text-lg mr-1" aria-hidden="true">+</span> Create {accountLabel}
            </DashboardButton>
          </div>

          <div className="flex flex-col lg:flex-row justify-between gap-4 lg:items-center">
            <div className="relative w-full" style={{ width: "200px", minWidth: "200px", flexShrink: 0 }}>
              <span className="absolute text-light-secondary-text left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true">⌕</span>
              <label htmlFor="user-search" className="sr-only">Search {accountLabel}s by name or email</label>
              <input
                id="user-search"
                className="pl-9 w-full pr-3.5 ring h-9 ring-gray-500/20 py-2 bg-gray-100 border-none rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="Search..."
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </div>
            <div className="flex items-center" style={{ display: "flex", flexWrap: "nowrap", flexShrink: 0, gap: "12px", alignItems: "center" }}>
              {!fixedRole && (
                <div style={{ flexShrink: 0 }}>
                  <label htmlFor="role-filter" className="sr-only">Filter by role</label>
                  <select id="role-filter" value={role} onChange={(event) => updateQuery({ role: event.target.value || null, page: null })} className="h-9 ring ring-gray-500/20 rounded-full bg-gray-100 px-3 text-sm text-light-primary-text border-none focus:outline-none focus:ring-2 focus:ring-primary" style={{ minWidth: "120px" }}>
                    <option value="">All roles</option>
                    {roles.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </div>
              )}
              <div style={{ flexShrink: 0 }}>
                <label htmlFor="status-filter" className="sr-only">Filter by account status</label>
                <select id="status-filter" value={status} onChange={(event) => updateQuery({ status: event.target.value || null, page: null })} className="h-9 ring ring-gray-500/20 rounded-full bg-gray-100 px-3 text-sm text-light-primary-text border-none focus:outline-none focus:ring-2 focus:ring-primary" style={{ minWidth: "140px" }}>
                  <option value="">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Disabled</option>
                </select>
              </div>
              {hasFilters && (
                <button type="button" onClick={() => { setSearchInput(""); router.replace(clearHref, { scroll: false }); }} className="h-9 px-3 rounded-full text-sm font-semibold text-primary hover:bg-primary-lighter" style={{ flexShrink: 0 }}>Clear filters</button>
              )}
            </div>
          </div>
        </div>

        {demoMode && (
          <div className="flex flex-col gap-3 border-t border-warning/30 bg-warning/10 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6" role="status">
            <p><strong>Demo data active.</strong> Identity Service is unreachable; changes stay in memory and reset on refresh.</p>
            <button type="button" onClick={() => { setDemoMode(false); setResult(null); setReloadVersion((version) => version + 1); }} className="h-8 shrink-0 rounded-full px-3 font-semibold text-warning-dark hover:bg-warning/15">Retry API</button>
          </div>
        )}

        {loadError ? (
          <div className="border-t border-gray-500/20 px-4 py-14 text-center">
            <div className="mx-auto size-11 rounded-full bg-error-alpha-16 text-error-dark flex items-center justify-center font-bold" aria-hidden="true">!</div>
            <h2 className="mt-4 font-bold text-light-primary-text">{adminAccounts ? "Admins" : "Users"} could not be loaded</h2>
            <p className="mt-2 text-sm text-light-secondary-text max-w-md mx-auto">{loadError}</p>
            <button type="button" onClick={() => setReloadVersion((version) => version + 1)} className="mt-5 h-9 px-5 rounded-full bg-primary text-white text-sm font-bold hover:bg-primary-dark">Try again</button>
          </div>
        ) : loading && !result ? (
          <div className="border-t border-gray-500/20 p-6 space-y-3" role="status" aria-label={`Loading ${accountLabel}s`}>
            {Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-12 rounded-xl bg-gray-100 animate-pulse" />)}
          </div>
        ) : result?.items.length === 0 ? (
          <div className="border-t border-gray-500/20 px-4 py-16 text-center">
            <div className="mx-auto size-12 rounded-full bg-primary-lighter text-primary-dark flex items-center justify-center text-xl" aria-hidden="true">◎</div>
            <h2 className="mt-4 font-bold text-light-primary-text">{hasFilters ? `No matching ${accountLabel}s` : `No ${accountLabel}s yet`}</h2>
            <p className="mt-2 text-sm text-light-secondary-text">{hasFilters ? "Try changing or clearing the current filters." : `Create the first Identity ${accountLabel} from this panel.`}</p>
            {hasFilters && <button type="button" onClick={() => { setSearchInput(""); router.replace(clearHref, { scroll: false }); }} className="mt-5 h-9 px-5 rounded-full ring ring-gray-500/20 text-primary text-sm font-bold hover:bg-gray-100">Clear filters</button>}
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-gray-500/20">
            <table className="w-full caption-bottom text-sm">
              <thead>
                <tr className="bg-gray-100 border-b border-gray-500/20">
                  <th className="h-12 p-3 pl-5 text-left text-light-primary-text text-sm font-semibold">No.</th>
                  <th className="h-12 p-3 text-left text-light-primary-text text-sm font-semibold">User</th>
                  <th className="h-12 p-3 text-left text-light-primary-text text-sm font-semibold">Phone</th>
                  <th className="h-12 p-3 text-left text-light-primary-text text-sm font-semibold">Roles</th>
                  <th className="h-12 p-3 text-left text-light-primary-text text-sm font-semibold">Created</th>
                  <th className="h-12 p-3 text-left text-light-primary-text text-sm font-semibold">Email</th>
                  <th className="h-12 p-3 text-left text-light-primary-text text-sm font-semibold">Status</th>
                  <th className="h-12 p-3 pr-5 text-right text-light-primary-text text-sm font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {result?.items.map((user, index) => {
                  const isCurrentAdmin = adminAccounts && user.id === effectiveCurrentAdminId;
                  return (
                    <tr key={user.id} className="border-b last:border-0 border-gray-500/20 hover:bg-gray-50/50">
                      <td className="px-3 py-3.5 pl-5 whitespace-nowrap text-light-secondary-text">{(currentPage - 1) * pageSize + index + 1}</td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <Avatar name={user.fullName} />
                          <div>
                            <span className="block text-sm font-semibold text-light-primary-text">{user.fullName}</span>
                            <span className="block text-xs text-light-secondary-text mt-0.5">{user.email}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap text-sm text-light-primary-text">{user.phone ?? "No phone"}</td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {user.roles.map((item) => <span key={item} className={`px-2 py-1 inline-flex rounded-full text-xs font-medium ${roleClass(item)}`}>{item}</span>)}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap text-sm text-light-primary-text">{formatDate(user.createdAt)}</td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <StatusBadge tone={user.isEmailVerified ? "success" : "warning"}>
                          {user.isEmailVerified ? "Verified" : "Unverified"}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <StatusBadge tone={user.isActive ? "success" : "error"}>
                          {user.isActive ? "Active" : "Inactive"}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-3.5 pr-5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={(event) => openEdit(user, event.currentTarget)} className="h-8 px-3 rounded-lg text-sm font-semibold text-primary hover:bg-primary-lighter" aria-label={`Edit ${user.fullName}`}>Edit</button>
                          <button
                            type="button"
                            disabled={isCurrentAdmin}
                            title={isCurrentAdmin ? "You cannot delete your own administrator account." : undefined}
                            onClick={(event) => askDelete(user, event.currentTarget)}
                            className="h-8 px-3 rounded-lg text-sm font-semibold text-error-dark hover:bg-error-alpha-16 disabled:opacity-40 disabled:cursor-not-allowed"
                            aria-label={isCurrentAdmin ? `Cannot delete current administrator ${user.fullName}` : `Delete ${user.fullName}`}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loadError && result && result.totalCount > 0 && (
          <div className="p-4 sm:px-6 border-t border-gray-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-sm text-light-secondary-text">
              <span>{rangeLabel}</span>
              <label htmlFor="page-size" className="sr-only">Users per page</label>
              <select id="page-size" value={pageSize} onChange={(event) => updateQuery({ pageSize: Number(event.target.value), page: null })} className="h-8 rounded-full ring ring-gray-500/20 bg-gray-100 px-2 text-sm border-none focus:outline-none focus:ring-2 focus:ring-primary">
                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} / page</option>)}
              </select>
            </div>
            <nav className="flex items-center gap-1 justify-end" aria-label={`${adminAccounts ? "Admin" : "User"} pagination`}>
              <button type="button" onClick={() => updateQuery({ page: null })} disabled={currentPage <= 1 || loading} className="h-8 px-2 rounded-lg text-sm hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed" aria-label="First page">First</button>
              <button type="button" onClick={() => updateQuery({ page: currentPage - 1 })} disabled={currentPage <= 1 || loading} className="size-8 rounded-lg text-lg hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed" aria-label="Previous page">‹</button>
              <span className="px-3 text-sm font-semibold text-light-primary-text" aria-current="page">Page {currentPage} of {totalPages}</span>
              <button type="button" onClick={() => updateQuery({ page: currentPage + 1 })} disabled={currentPage >= totalPages || loading} className="size-8 rounded-lg text-lg hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed" aria-label="Next page">›</button>
              <button type="button" onClick={() => updateQuery({ page: totalPages })} disabled={currentPage >= totalPages || loading} className="h-8 px-2 rounded-lg text-sm hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed" aria-label="Last page">Last</button>
            </nav>
          </div>
        )}
      </DashboardCard>

      {drawer && (accessToken || demoMode) && (
        <UserDrawer
          mode={drawer.mode}
          userId={drawer.userId}
          accessToken={accessToken ?? ""}
          adminAccounts={adminAccounts}
          demoMode={demoMode}
          currentAdminId={adminAccounts ? effectiveCurrentAdminId : ""}
          initialRole={fixedRole}
          onClose={closeDrawer}
          onSaved={handleSaved}
        />
      )}

      {deleteTarget && (
        <DeleteUserDialog
          user={deleteTarget}
          deleting={deleting}
          error={deleteError}
          onCancel={cancelDelete}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </>
  );
}
