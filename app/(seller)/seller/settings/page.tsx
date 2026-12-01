"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { DashboardButton, DashboardCard, ProductImage, StatusBadge } from "@/components/dashboard/ui";
import { DashboardToast } from "@/components/dashboard/Dialog";
import AddressMapPicker from "@/components/location/AddressMapPicker";
import { useSellerDemo, type StoreSettings } from "@/components/seller/SellerDemoProvider";
import { updateStore, uploadStoreAvatar } from "@/lib/api/store";
import { STORE_FALLBACK_IMAGE } from "@/lib/image-assets";

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

interface SellerSettingsFormProps {
  settings: StoreSettings;
  setSettings: (settings: StoreSettings | ((prev: StoreSettings) => StoreSettings)) => void;
  loadError: string;
  retryApi: () => void;
  accessToken: string | null;
}

function SellerSettingsForm({
  settings,
  setSettings,
  loadError,
  retryApi,
  accessToken,
}: SellerSettingsFormProps) {
  const [draft, setDraft] = useState(() => structuredClone(settings));
  const [avatarObjectUrl, setAvatarObjectUrl] = useState("");
  const [avatarFileName, setAvatarFileName] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const inputClass =
    "mt-2 h-10 w-full rounded-xl border-none bg-gray-100 px-3.5 text-sm ring ring-gray-500/20 focus:ring-2 focus:ring-primary";

  useEffect(() => {
    return () => {
      if (avatarObjectUrl) URL.revokeObjectURL(avatarObjectUrl);
    };
  }, [avatarObjectUrl]);

  async function handleAvatarChange(file: File | null | undefined) {
    if (!file) return;
    setError("");

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError("Only JPG, PNG, or WebP images are allowed for store avatar.");
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setError("Store avatar must be smaller than 5MB.");
      return;
    }

    if (avatarObjectUrl) URL.revokeObjectURL(avatarObjectUrl);
    const localPreviewUrl = URL.createObjectURL(file);
    setAvatarObjectUrl(localPreviewUrl);
    setAvatarFileName(file.name);

    if (!accessToken || loadError) {
      setDraft((curr) => ({ ...curr, avatarUrl: localPreviewUrl }));
      setToast("Store avatar preview updated (demo mode).");
      return;
    }

    setAvatarUploading(true);
    try {
      const updated = await uploadStoreAvatar(accessToken, file);
      setDraft((curr) => ({ ...curr, avatarUrl: updated.avatarUrl }));
      setSettings((curr) => ({ ...curr, avatarUrl: updated.avatarUrl }));
      URL.revokeObjectURL(localPreviewUrl);
      setAvatarObjectUrl("");
      setToast("Store avatar updated.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to upload store avatar.");
    } finally {
      setAvatarUploading(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSaving(true);
    try {
      if (accessToken && !loadError) {
        const store = await updateStore(accessToken, draft.id, {
          name: draft.name,
          description: draft.description,
          address: draft.address,
          province: draft.province || null,
          commune: draft.commune || null,
          latitude: draft.latitude,
          longitude: draft.longitude,
          phone: draft.phone,
          bankAccount: draft.bankAccount || null,
          licenseUrl: draft.licenseUrl || null,
        });
        const saved = { ...draft, ...store };
        setSettings(structuredClone(saved));
        setDraft(structuredClone(saved));
        setToast("Store settings saved.");
      } else {
        setSettings(structuredClone(draft));
        setDraft(structuredClone(draft));
        setToast("Store settings saved (demo mode).");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save store settings.");
    } finally {
      setIsSaving(false);
    }
  }

  function cancel() {
    setDraft(structuredClone(settings));
    setError("");
    setToast("Unsaved changes were discarded.");
  }

  return (
    <>
      {toast && <DashboardToast key={toast}>{toast}</DashboardToast>}
      <form onSubmit={save} className="space-y-6">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-primary">Store profile</p>
          <h1 className="text-xl font-bold">Settings</h1>
        </div>
        {loadError && (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-xl bg-warning/10 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
          >
            <p>
              <strong>Demo data active.</strong> {loadError}
            </p>
            <button
              type="button"
              onClick={retryApi}
              className="h-8 shrink-0 rounded-full px-3 font-semibold text-warning-dark hover:bg-warning/15"
            >
              Retry API
            </button>
          </div>
        )}
        <DashboardCard className="space-y-6 p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Store information</h2>
              <p className="mt-1 text-sm text-light-secondary-text">Public and seller-editable store details.</p>
            </div>
            <div className="flex gap-2">
              <StatusBadge tone={draft.isVerify ? "success" : "warning"}>
                {draft.isVerify ? "Verified" : "Unverified"}
              </StatusBadge>
              <StatusBadge tone={draft.isActive ? "success" : "error"}>
                {draft.isActive ? "Active" : "Inactive"}
              </StatusBadge>
            </div>
          </div>
          <div>
            <label className="flex min-h-40 max-w-md cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-gray-500/30 bg-gray-50 p-4 text-center hover:bg-gray-100">
              <span className="size-20 overflow-hidden rounded-full bg-gray-100">
                <ProductImage
                  alt={draft.name || "Store avatar"}
                  src={avatarObjectUrl || draft.avatarUrl || STORE_FALLBACK_IMAGE}
                />
              </span>
              <strong className="mt-3 text-sm">
                {avatarUploading
                  ? "Uploading avatar…"
                  : avatarFileName || (draft.avatarUrl ? "Change store avatar" : "Choose store avatar")}
              </strong>
              <span className="mt-1 text-xs text-light-secondary-text">
                JPG, PNG, or WebP up to 5MB.
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={avatarUploading}
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.currentTarget.value = "";
                  void handleAvatarChange(file);
                }}
              />
            </label>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <label className="text-sm font-semibold">
              Store name *
              <input
                required
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                className={inputClass}
              />
            </label>
            <label className="text-sm font-semibold">
              Phone number
              <input
                type="tel"
                value={draft.phone ?? ""}
                onChange={(event) => setDraft({ ...draft, phone: event.target.value || null })}
                className={inputClass}
              />
            </label>
            <label className="text-sm font-semibold md:col-span-2">
              Description
              <textarea
                rows={4}
                value={draft.description ?? ""}
                onChange={(event) => setDraft({ ...draft, description: event.target.value || null })}
                className="mt-2 w-full rounded-xl border-none bg-gray-100 p-3.5 text-sm ring ring-gray-500/20 focus:ring-2 focus:ring-primary"
              />
            </label>
            <div className="md:col-span-2">
              <AddressMapPicker
                label="Store address & map location"
                required
                value={{
                  address: draft.address ?? "",
                  province: draft.province ?? "",
                  commune: draft.commune ?? "",
                  latitude: draft.latitude ?? null,
                  longitude: draft.longitude ?? null,
                }}
                onChange={(loc) => {
                  setDraft((curr) => ({
                    ...curr,
                    address: loc.address,
                    province: loc.province ?? "",
                    commune: loc.commune ?? "",
                    latitude: loc.latitude ?? curr.latitude,
                    longitude: loc.longitude ?? curr.longitude,
                  }));
                }}
              />
            </div>
            <label className="text-sm font-semibold">
              Bank account
              <input
                value={draft.bankAccount}
                onChange={(event) => setDraft({ ...draft, bankAccount: event.target.value })}
                className={inputClass}
              />
            </label>
            <label className="text-sm font-semibold">
              License URL
              <input
                type="url"
                value={draft.licenseUrl}
                onChange={(event) => setDraft({ ...draft, licenseUrl: event.target.value })}
                className={inputClass}
              />
            </label>
          </div>
        </DashboardCard>
        {error && (
          <div role="alert" className="rounded-xl bg-error-alpha-16 px-4 py-3 text-sm text-error-dark">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-3">
          <DashboardButton disabled={isSaving} variant="secondary" onClick={cancel}>
            Cancel
          </DashboardButton>
          <DashboardButton disabled={isSaving} type="submit">
            {isSaving ? "Saving…" : "Save settings"}
          </DashboardButton>
        </div>
      </form>
    </>
  );
}

export default function SellerSettings() {
  const { accessToken } = useAuth();
  const {
    settings,
    setSettings,
    settingsLoading: loading,
    settingsDemoReason: loadError,
    retryApi,
  } = useSellerDemo();

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-primary">Store profile</p>
          <h1 className="text-xl font-bold">Settings</h1>
        </div>
        <DashboardCard className="p-8 text-center text-sm text-light-secondary-text" role="status">
          Loading store information…
        </DashboardCard>
      </div>
    );
  }

  return (
    <SellerSettingsForm
      settings={settings}
      setSettings={setSettings}
      loadError={loadError}
      retryApi={retryApi}
      accessToken={accessToken}
    />
  );
}
