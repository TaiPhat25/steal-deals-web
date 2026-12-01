import { apiRequest } from "@/lib/api/client";
import type {
  AdminOrderStatisticsPeriod,
  AdminOrderStatisticsResponse,
  CreateOrderRequest,
  OrderResponse,
  PagedResult,
} from "@/lib/api/dashboard-types";

const ORDER_API_BASE_URL = process.env.NEXT_PUBLIC_ORDER_API_URL;

function orderApiBaseUrl() {

  return ORDER_API_BASE_URL ?? "";
}

function bearer(accessToken: string) {
  return { Authorization: `Bearer ${accessToken}` };
}

export function createOrder(accessToken: string, request: CreateOrderRequest) {
  return apiRequest<OrderResponse>(
    "/api/order/orders",
    { method: "POST", headers: bearer(accessToken), body: request },
    orderApiBaseUrl(),
  );
}

export type CheckoutFromCartRequest = {
  storeId: string;
  contactNameSnapshot: string;
  contactPhoneSnapshot: string;
  deliveryType: string;
  deliveryAddress: string;
};

export function checkoutFromCart(accessToken: string, request: CheckoutFromCartRequest) {
  return apiRequest<OrderResponse>(
    "/api/order/orders/checkout-from-cart",
    { method: "POST", headers: bearer(accessToken), body: request },
    orderApiBaseUrl(),
  );
}

export function getOrder(accessToken: string, id: string) {
  return apiRequest<OrderResponse>(
    `/api/order/orders/${encodeURIComponent(id)}`,
    { method: "GET", headers: bearer(accessToken) },
    orderApiBaseUrl(),
  );
}

export function listMyOrders(accessToken: string) {
  return apiRequest<OrderResponse[]>(
    "/api/order/orders/my-orders",
    { method: "GET", headers: bearer(accessToken) },
    orderApiBaseUrl(),
  );
}

export function listStoreOrders(accessToken: string, storeId: string) {
  return apiRequest<OrderResponse[]>(
    `/api/order/orders/store/${encodeURIComponent(storeId)}`,
    { method: "GET", headers: bearer(accessToken) },
    orderApiBaseUrl(),
  );
}

export function updateOrderStatus(accessToken: string, id: string, status: string) {
  return apiRequest<OrderResponse>(
    `/api/order/orders/${encodeURIComponent(id)}/status`,
    { method: "PATCH", headers: bearer(accessToken), body: { status } },
    orderApiBaseUrl(),
  );
}

export function markOrderNoShow(accessToken: string, id: string) {
  return apiRequest<OrderResponse>(
    `/api/order/orders/${encodeURIComponent(id)}/no-show`,
    { method: "POST", headers: bearer(accessToken) },
    orderApiBaseUrl(),
  );
}

export function getAdminOrderStatistics(
  accessToken: string,
  period: AdminOrderStatisticsPeriod = "month",
) {
  const query = new URLSearchParams({ period });
  return apiRequest<AdminOrderStatisticsResponse>(
    `/api/order/orders/admin/statistics?${query.toString()}`,
    { method: "GET", headers: bearer(accessToken) },
    orderApiBaseUrl(),
  );
}

export function listAdminOrders(
  accessToken: string,
  options?: { page?: number; pageSize?: number; status?: string },
) {
  const query = new URLSearchParams();
  if (options?.page) query.set("page", String(options.page));
  if (options?.pageSize) query.set("pageSize", String(options.pageSize));
  if (options?.status) query.set("status", options.status);
  const suffix = query.toString() ? `?${query.toString()}` : "";

  return apiRequest<PagedResult<OrderResponse>>(
    `/api/order/orders/admin${suffix}`,
    { method: "GET", headers: bearer(accessToken) },
    orderApiBaseUrl(),
  );
}
