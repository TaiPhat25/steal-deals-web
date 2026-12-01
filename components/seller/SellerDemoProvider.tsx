"use client";

import {
  useCallback,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { listStoreOrders } from "@/lib/api/order";
import { ApiClientError } from "@/lib/api/client";
import { getMyStore, listStoreBags } from "@/lib/api/store";
import type {
  OrderResponse,
  StoreProfileResponse,
  SurpriseBagResponse,
} from "@/lib/api/dashboard-types";

export type BagStatus = "Active" | "Draft" | "Sold out";
export type SurplusBag = Omit<SurpriseBagResponse, "status"> & {
  status: string;
  imageName?: string;
};
export type OrderStatus =
  | "Pending"
  | "InventoryReservationFailed"
  | "PaymentFailed"
  | "Confirmed"
  | "NoShow"
  | "Cancelled";
export type SellerOrder = Omit<OrderResponse, "status"> & { status: string };

export type StoreSettings = StoreProfileResponse;

type SellerDemoValue = {
  products: SurplusBag[];
  setProducts: Dispatch<SetStateAction<SurplusBag[]>>;
  orders: SellerOrder[];
  setOrders: Dispatch<SetStateAction<SellerOrder[]>>;
  settings: StoreSettings | null;
  setSettings: Dispatch<SetStateAction<StoreSettings | null>>;
  settingsLoading: boolean;
  settingsError: string;
  productsLoading: boolean;
  productsError: string;
  ordersLoading: boolean;
  ordersError: string;
  retryApi: () => void;
};

const SellerDemoContext = createContext<SellerDemoValue | null>(null);

export default function SellerDemoProvider({ children }: { children: ReactNode }) {
  const { accessToken, isInitialized } = useAuth();
  const [products, setProducts] = useState<SurplusBag[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState("");
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState("");
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState("");
  const [reloadVersion, setReloadVersion] = useState(0);
  const retryApi = useCallback(() => setReloadVersion((version) => version + 1), []);

  useEffect(() => {
    if (!isInitialized) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      setSettingsLoading(true);
      setProductsLoading(true);
      setOrdersLoading(true);
      setSettingsError("");
      setProductsError("");
      setOrdersError("");

      const failAll = (message: string) => {
        setSettings(null);
        setProducts([]);
        setOrders([]);
        setSettingsError(message);
        setProductsError(message);
        setOrdersError(message);
        setSettingsLoading(false);
        setProductsLoading(false);
        setOrdersLoading(false);
      };

      if (!accessToken) {
        failAll("A seller session is not available.");
        return;
      }

      void getMyStore(accessToken)
        .then(async (store) => {
          if (!active) return;
          setSettings(store);
          setSettingsLoading(false);

          const [bags, storeOrders] = await Promise.allSettled([
            listStoreBags(store.id),
            listStoreOrders(accessToken, store.id),
          ]);
          if (!active) return;

          if (bags.status === "fulfilled") {
            setProducts(bags.value);
          } else {
            setProducts([]);
            setProductsError(
              bags.reason instanceof ApiClientError
                ? bags.reason.message
                : bags.reason instanceof Error
                  ? bags.reason.message
                  : "Unable to load surprise bags. Please try again.",
            );
          }

          if (storeOrders.status === "fulfilled") {
            setOrders(storeOrders.value);
          } else {
            setOrders([]);
            setOrdersError(
              storeOrders.reason instanceof ApiClientError
                ? storeOrders.reason.message
                : storeOrders.reason instanceof Error
                  ? storeOrders.reason.message
                  : "Unable to load store orders. Please try again.",
            );
          }
          setProductsLoading(false);
          setOrdersLoading(false);
        })
        .catch((caught) => {
          if (!active) return;
          failAll(
            caught instanceof Error
              ? caught.message
              : "Unable to load your store. Please try again.",
          );
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [accessToken, isInitialized, reloadVersion]);

  const value = useMemo(
    () => ({
      products,
      setProducts,
      orders,
      setOrders,
      settings,
      setSettings,
      settingsLoading,
      settingsError,
      productsLoading,
      productsError,
      ordersLoading,
      ordersError,
      retryApi,
    }),
    [
      orders,
      ordersError,
      ordersLoading,
      products,
      productsError,
      productsLoading,
      retryApi,
      settings,
      settingsError,
      settingsLoading,
    ],
  );
  return <SellerDemoContext.Provider value={value}>{children}</SellerDemoContext.Provider>;
}

export function useSellerDemo() {
  const value = useContext(SellerDemoContext);
  if (!value) throw new Error("useSellerDemo must be used inside SellerDemoProvider.");
  return value;
}
