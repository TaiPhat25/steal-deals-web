"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import ProductForm from "@/components/seller/ProductForm";
import { useSellerDemo } from "@/components/seller/SellerDemoProvider";
import { createBag } from "@/lib/api/store";

export default function AddProduct() {
  const router = useRouter();
  const { accessToken } = useAuth();
  const { setProducts } = useSellerDemo();

  return (
    <ProductForm
      title="Create Surprise Bag"
      onSave={async (input) => {
        const { imageName, image, ...request } = input;
        if (!accessToken) throw new Error("Sign in as a seller before creating a bag.");
        const created = await createBag(accessToken, {
          ...request,
          image: image ?? null,
        });
        setProducts((items) => [{ ...created, ...(imageName ? { imageName } : {}) }, ...items]);
        router.push("/seller/products");
      }}
    />
  );
}
