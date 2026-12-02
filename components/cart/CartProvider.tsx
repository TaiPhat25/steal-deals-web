"use client";

import { createContext, useContext } from "react";
import { useRedisCart } from "@/components/cart/useRedisCart";

type CartContextValue = ReturnType<typeof useRedisCart>;

const CartContext = createContext<CartContextValue | undefined>(undefined);

export default function CartProvider({ children }: { children: React.ReactNode }) {
  const cart = useRedisCart();

  return <CartContext.Provider value={cart}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);

  if (!context) throw new Error("useCart must be used inside CartProvider.");

  return context;
}
