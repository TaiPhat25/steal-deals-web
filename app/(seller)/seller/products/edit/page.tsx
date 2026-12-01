"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import ProductForm from "@/components/seller/ProductForm";
import { DashboardButton, DashboardCard } from "@/components/dashboard/ui";
import { useSellerDemo } from "@/components/seller/SellerDemoProvider";
import { updateBag, updateBagStatus } from "@/lib/api/store";

function EditProductContent() {
  const router = useRouter();
  const id = useSearchParams().get("id");
  const { accessToken } = useAuth();
  const { products, setProducts, productsLoading, productsError, retryApi } = useSellerDemo();
  const product = products.find((item) => item.id === id);

  if (productsLoading) {
    return (
      <DashboardCard className="p-8 text-center text-sm text-light-secondary-text" role="status">
        Loading surprise bag…
      </DashboardCard>
    );
  }

  if (!product) {
    return (
      <DashboardCard className="p-8 text-center">
        <h1 className="text-xl font-bold">{productsError ? "Unable to load surprise bag" : "Surprise bag not found"}</h1>
        <p className="mt-2 text-sm text-light-secondary-text" role={productsError ? "alert" : undefined}>
          {productsError || "The selected bag does not exist or was deleted."}
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <Link
            href="/seller/products"
            className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-sm font-bold text-white"
          >
            Back to bags
          </Link>
          {productsError && (
            <DashboardButton variant="secondary" onClick={retryApi}>
              Retry
            </DashboardButton>
          )}
        </div>
      </DashboardCard>
    );
  }

  return (
    <ProductForm
      title={`Edit ${product.name}`}
      initial={product}
      onSave={async (input) => {
        const { categoryIds, image, imageUrl, ...fields } = input;
        if (!accessToken) throw new Error("A seller session is required to update this bag.");
        const { imageName, status, ...request } = fields;
        const updated = await updateBag(accessToken, product.id, {
          ...request,
          categoryIds,
          image: image ?? null,
          imageUrl: imageUrl ?? null,
        });
        if (updated.status !== status) await updateBagStatus(accessToken, product.id, status);
        setProducts((items) =>
          items.map((item) =>
            item.id === product.id ? { ...updated, status, ...(imageName ? { imageName } : {}) } : item,
          ),
        );
        router.push(`/seller/products/details?id=${product.id}`);
      }}
    />
  );
}

export default function EditProduct() {
  return (
    <Suspense fallback={null}>
      <EditProductContent />
    </Suspense>
  );
}
