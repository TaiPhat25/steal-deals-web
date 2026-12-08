"use client";

import { memo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useCart } from "@/components/cart/CartProvider";
import AddToCartDialog from "@/components/cart/AddToCartDialog";
import { useToast } from "@/components/notifications/ToastProvider";
import { shouldUseUnoptimizedImage } from "@/lib/image-assets";

export type SurpriseBag = {
  backendId?: string;
  storeId?: string;
  slug: string;
  imageSrc: string;
  imageAlt: string;
  name: string;
  description?: string | null;
  storeName: string;
  category: string;
  originalPrice: number;
  salePrice: number;
  discountPercent: number;
  pickupWindow: string;
  distance: string;
  distanceKm?: number;
  remainingQuantity: number;
  availabilityLabel: string;
  storeSlug?: string;
};

const DEFAULT_IMAGE_SIZES = "(max-width: 575px) 78vw, (max-width: 991px) 40vw, (max-width: 1199px) 30vw, 228px";
const priceFormatter = new Intl.NumberFormat("en-US");

function formatPrice(value: number) {
  return `${priceFormatter.format(value)} VND`;
}

function SurpriseBagCard({
  bag,
  eager = false,
  imageSizes = DEFAULT_IMAGE_SIZES,
}: {
  bag: SurpriseBag;
  eager?: boolean;
  imageSizes?: string;
}) {
  const { addItem } = useCart();
  const { showToast } = useToast();
  const [isAdded, setIsAdded] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const productKey = bag.backendId ?? bag.slug;
  const productHref = `/product?bag=${encodeURIComponent(productKey)}`;
  const categoryHref = `/products?category=${encodeURIComponent(bag.category)}`;

  async function handleAddToCart() {
    if (isAdding) return;
    setIsAdding(true);
    try {
      await addItem(bag, 1);
      setIsAdded(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to add this bag.", "error");
    } finally {
      setIsAdding(false);
    }
  }

  return (
    <>
      <article className="surprise-bag-card">
      <div className="surprise-bag-card__media">
        <Link href={productHref} aria-label={`View ${bag.name}`}>
          <Image
            src={bag.imageSrc}
            width={300}
            height={225}
            sizes={imageSizes}
            alt={bag.imageAlt}
            loading={eager ? "eager" : "lazy"}
            preload={eager}
            unoptimized={shouldUseUnoptimizedImage(bag.imageSrc)}
          />
        </Link>
        <span className="surprise-bag-card__badge">Save {bag.discountPercent}%</span>
        <span className="surprise-bag-card__expiry">{bag.availabilityLabel}</span>
      </div>

      <div className="surprise-bag-card__body">
        <Link href={categoryHref} className="surprise-bag-card__category">
          {bag.category}
        </Link>
        <h3 className="surprise-bag-card__title">
          <Link href={productHref}>{bag.name}</Link>
        </h3>
        <div className="surprise-bag-card__store-row">
          <p className="surprise-bag-card__store">{bag.storeName}</p>
          {bag.storeId || bag.storeSlug ? (
            <Link
              href={`/stores/${encodeURIComponent(bag.storeId ?? bag.storeSlug ?? "")}`}
              className="surprise-bag-card__store-link"
            >
              View Store
            </Link>
          ) : null}
        </div>

        <div className="surprise-bag-card__pricing">
          <strong>{formatPrice(bag.salePrice)}</strong>
          <del>{formatPrice(bag.originalPrice)}</del>
        </div>

        <dl className="surprise-bag-card__details">
          <div>
            <dt>Pickup</dt>
            <dd>{bag.pickupWindow}</dd>
          </div>
          <div>
            <dt>Distance</dt>
            <dd>{bag.distance}</dd>
          </div>
          <div>
            <dt>Available</dt>
            <dd>{bag.remainingQuantity} bags left</dd>
          </div>
        </dl>

        <div className="surprise-bag-card__actions">
          <Link href={productHref} className="btn btn-outline-primary-2">
            View Details
          </Link>
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={isAdding || bag.remainingQuantity < 1}
            className="btn btn-primary"
          >
            {isAdding ? "Adding..." : "Add to Cart"}
          </button>
        </div>
        {/* Wishlist is intentionally disabled for near-expiry surprise bags. */}
        {/*
        <Link href={`/wishlist?bag=${encodeURIComponent(bag.slug)}`} className="surprise-bag-card__wishlist">
          <i className="icon-heart-o" aria-hidden="true"></i>
          Add to wishlist
        </Link>
        */}
      </div>
      </article>
      {isAdded && (
        <AddToCartDialog bag={bag} quantity={1} onClose={() => setIsAdded(false)} />
      )}
    </>
  );
}

export default memo(SurpriseBagCard);
