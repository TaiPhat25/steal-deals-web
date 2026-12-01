export type CategoryResponse = {
  id: string;
  name: string;
  slug: string;
  iconUrl: string | null;
  isActive: boolean;
};

export type StoreProfileResponse = {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  address: string | null;
  province?: string | null;
  commune?: string | null;
  latitude: number;
  longitude: number;
  avatarUrl: string | null;
  phone: string | null;
  ratingScore: number;
  reviewCount?: number;
  distanceKm?: number | null;
  isVerify: boolean;
  isActive: boolean;
  createdAt: string;
};

export type PendingStoreResponse = Omit<StoreProfileResponse, "ratingScore"> & {
  licenseUrl: string | null;
};

export type SurpriseBagResponse = {
  id: string;
  storeId: string;
  storeName: string;
  name: string;
  description: string | null;
  imageUrl?: string | null;
  originalPrice: number;
  salePrice: number;
  quantityTotal: number;
  quantityRemaining: number;
  pickupStartTime: string;
  pickupEndTime: string;
  expiryDate: string;
  status: string;
  categories: CategoryResponse[];
  distanceKm?: number | null;
  createdAt: string;
};

export type OrderItemResponse = {
  id: string;
  bagId: string;
  bagNameSnapshot: string;
  unitPriceSnapshot: number;
  quantity: number;
  subtotal: number;
};

export type CreateOrderRequest = {
  storeId: string;
  storeNameSnapshot: string;
  contactNameSnapshot: string;
  contactPhoneSnapshot: string;
  deliveryFee: number;
  voucherDiscount: number;
  deliveryType: string;
  deliveryAddress: string;
  items: Array<{
    bagId: string;
    bagNameSnapshot: string;
    unitPriceSnapshot: number;
    quantity: number;
  }>;
};

export type OrderResponse = {
  id: string;
  userId: string;
  storeId: string;
  storeNameSnapshot: string;
  contactNameSnapshot: string;
  contactPhoneSnapshot: string;
  deliveryFee: number;
  voucherDiscount: number;
  totalAmount: number;
  deliveryType: string;
  deliveryAddress: string;
  pickupCode: string | null;
  status: string;
  pickupDeadline: string | null;
  canMarkNoShow: boolean;
  noShowIneligibleReason: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemResponse[];
};

export type PagedResult<T> = {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages?: number;
};

export type StoreReviewResponse = {
  id: string;
  orderId: string;
  buyerId: string;
  buyerName: string;
  storeId: string;
  storeName?: string | null;
  bagId: string;
  bagName: string | null;
  ratingScore: number;
  comment: string | null;
  storeReply: string | null;
  repliedAt: string | null;
  createdAt: string;
  isReported?: boolean;
};

export type PublicStoreReviewResponse = {
  id: string;
  orderId: string;
  buyerId: string;
  buyerName: string;
  ratingScore: number;
  comment: string | null;
  storeReply: string | null;
  createdAt: string;
};

export const CURRENT_ORDER_STATUSES = [
  "Pending",
  "InventoryReservationFailed",
  "PaymentFailed",
  "Confirmed",
  "NoShow",
  "Cancelled",
] as const;

export type AdminOrderStatisticsPeriod = "day" | "month" | "all";

export type AdminOrderStatusCounts = {
  pending: number;
  confirmed: number;
  noShow: number;
  cancelled: number;
  inventoryReservationFailed: number;
  paymentFailed: number;
};

export type AdminOrderStatisticsResponse = {
  period: AdminOrderStatisticsPeriod;
  fromUtc: string | null;
  toUtc: string | null;
  confirmedOrderValue: number;
  totalOrders: number;
  activeCustomers: number;
  activeStores: number;
  statusCounts: AdminOrderStatusCounts;
};

export type CategorySuggestionStatus =
  | "Pending"
  | "Approved"
  | "Rejected"
  | string;

export type CategorySuggestionResponse = {
  id: string;
  storeId: string;
  storeName: string;
  suggestedName: string;
  status: CategorySuggestionStatus;
  adminComment?: string | null;
  createdAt: string;
};

export type CreateCategorySuggestionRequest = {
  suggestedName: string;
};

export type ReviewCategorySuggestionRequest = {
  status: "Approved" | "Rejected" | string;
  adminComment?: string | null;
  iconUrl?: string | null;
  officialCategoryName?: string | null;
};
