import { apiRequest } from "@/lib/api/client";
import { filterAvailableBags } from "@/lib/bag-availability";
import type {
  CategoryResponse,
  CategorySuggestionResponse,
  CreateCategorySuggestionRequest,
  PagedResult,
  PendingStoreResponse,
  ReviewCategorySuggestionRequest,
  StoreProfileResponse,
  StoreReviewResponse,
  SurpriseBagResponse,
} from "@/lib/api/dashboard-types";

export type CreateCategoryRequest = {
  name: string;
  slug: string;
  iconUrl?: string | null;
};

export type UpdateCategoryRequest = CreateCategoryRequest & {
  isActive: boolean;
};

export type CreateBagRequest = {
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  originalPrice: number;
  salePrice: number;
  quantityTotal: number;
  status: string;
  pickupStartTime: string;
  pickupEndTime: string;
  expiryDate: string;
  categoryIds?: string[];
  image?: File | null;
};

export type UpdateStoreRequest = {
  name: string;
  description?: string | null;
  address?: string | null;
  province?: string | null;
  commune?: string | null;
  latitude: number;
  longitude: number;
  phone?: string | null;
  bankAccount?: string | null;
  licenseUrl?: string | null;
};

export type CreateStoreRequest = {
  name: string;
  description?: string | null;
  address?: string | null;
  province?: string | null;
  commune?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone?: string | null;
  bankAccount?: string | null;
  licenseUrl?: string | null;
};

export type NearbyBagsRequest = {
  latitude: number;
  longitude: number;
  radiusInKm?: number;
  limit?: number;
  status?: string;
  query?: string;
  category?: string;
  sortBy?: "distance" | "price" | "rating" | "name";
  sortOrder?: "asc" | "desc";
};

export {
  autocompleteLocations,
  getLocationPlaceDetail,
  type AutocompleteSuggestionResponse,
  type LocationAutocompleteQueryRequest,
  type LocationPlaceDetailQueryRequest,
  type PlaceDetailResponse,
} from "@/lib/api/location";

export type UpdateBagRequest = Omit<CreateBagRequest, "status"> & {
  status?: string;
};

export type ReviewFilterRequest = {
  page?: number;
  pageSize?: number;
  ratingScore?: number;
  hasReply?: boolean;
  search?: string;
  isReported?: boolean;
};

export type CreateReviewRequest = {
  orderId: string;
  bagId: string;
  ratingScore: number;
  comment?: string | null;
};

const STORE_API_BASE_URL = process.env.NEXT_PUBLIC_STORE_API_URL;
const publicListRequests = new Map<string, Promise<unknown>>();
const DATE_TIME_OFFSET_PATTERN = /(?:Z|[+-]\d{2}:\d{2})$/i;

export function normalizeStoreUtcDateTime(value: string) {
  return DATE_TIME_OFFSET_PATTERN.test(value) ? value : `${value}Z`;
}

export function normalizeSurpriseBagResponse(
  bag: SurpriseBagResponse,
): SurpriseBagResponse {
  return {
    ...bag,
    pickupStartTime: normalizeStoreUtcDateTime(bag.pickupStartTime),
    pickupEndTime: normalizeStoreUtcDateTime(bag.pickupEndTime),
    expiryDate: normalizeStoreUtcDateTime(bag.expiryDate),
    createdAt: normalizeStoreUtcDateTime(bag.createdAt),
  };
}

function dedupePublicListRequest<T>(key: string, request: () => Promise<T>) {
  if (typeof window === "undefined") {
    return request();
  }

  const existingRequest = publicListRequests.get(key) as
    | Promise<T>
    | undefined;

  if (existingRequest) {
    return existingRequest;
  }

  const pendingRequest = request().finally(() => {
    if (publicListRequests.get(key) === pendingRequest) {
      publicListRequests.delete(key);
    }
  });

  publicListRequests.set(key, pendingRequest);
  return pendingRequest;
}

function storeApiBaseUrl() {
  return STORE_API_BASE_URL ?? "";
}

function bearer(accessToken: string) {
  return { Authorization: `Bearer ${accessToken}` };
}

export function listCategories() {
  return dedupePublicListRequest("categories", () =>
    apiRequest<CategoryResponse[]>(
      "/api/store/categories",
      { method: "GET" },
      storeApiBaseUrl(),
    ),
  );
}

export function listStores() {
  return dedupePublicListRequest("stores", () =>
    apiRequest<StoreProfileResponse[]>(
      "/api/store/stores",
      { method: "GET" },
      storeApiBaseUrl(),
    ),
  );
}

function buildNearbyBagsQuery(request: NearbyBagsRequest) {
  const params = new URLSearchParams({
    latitude: String(request.latitude),
    longitude: String(request.longitude),
  });

  if (request.radiusInKm !== undefined) params.set("radiusInKm", String(request.radiusInKm));
  if (request.limit !== undefined) params.set("limit", String(request.limit));
  if (request.status) params.set("status", request.status);
  if (request.query) params.set("query", request.query);
  if (request.category) params.set("category", request.category);
  if (request.sortBy) params.set("sortBy", request.sortBy);
  if (request.sortOrder) params.set("sortOrder", request.sortOrder);

  return params.toString();
}

export function listNearbyBags(request: NearbyBagsRequest) {
  return apiRequest<SurpriseBagResponse[]>(
    `/api/store/bags/nearby?${buildNearbyBagsQuery(request)}`,
    { method: "GET" },
    storeApiBaseUrl(),
  ).then((bags) => bags.map(normalizeSurpriseBagResponse));
}

export function getStore(id: string) {
  return apiRequest<StoreProfileResponse>(
    `/api/store/stores/${encodeURIComponent(id)}`,
    { method: "GET" },
    storeApiBaseUrl(),
  );
}

export function createStore(
  accessToken: string,
  request: CreateStoreRequest,
) {
  return apiRequest<StoreProfileResponse>(
    "/api/store/stores",
    { method: "POST", headers: bearer(accessToken), body: request },
    storeApiBaseUrl(),
  );
}

export function listPendingStores(accessToken: string) {
  return apiRequest<PendingStoreResponse[]>(
    "/api/store/stores/pending",
    { method: "GET", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function listBags() {
  return dedupePublicListRequest("bags", () =>
    apiRequest<SurpriseBagResponse[]>(
      "/api/store/bags",
      { method: "GET" },
      storeApiBaseUrl(),
    ).then((bags) => bags.map(normalizeSurpriseBagResponse)),
  );
}

export async function listAvailableBags(now = Date.now()) {
  return filterAvailableBags(await listBags(), now);
}

export async function listAvailableNearbyBags(
  request: NearbyBagsRequest,
  now = Date.now(),
) {
  return filterAvailableBags(await listNearbyBags(request), now);
}

export async function listAvailableBagsWithDistances(
  request: NearbyBagsRequest,
  now = Date.now(),
) {
  const bags = await listAvailableBags(now);
  const nearbyBags = await listNearbyBags(request).catch(() => []);
  const distances = new Map(
    nearbyBags
      .filter((bag) => bag.distanceKm !== null && bag.distanceKm !== undefined)
      .map((bag) => [bag.id, bag.distanceKm as number]),
  );

  return bags.map((bag) => ({
    ...bag,
    distanceKm: distances.get(bag.id) ?? null,
  }));
}

export function getBag(id: string) {
  return apiRequest<SurpriseBagResponse>(
    `/api/store/bags/${encodeURIComponent(id)}`,
    { method: "GET" },
    storeApiBaseUrl(),
  ).then(normalizeSurpriseBagResponse);
}

export function createCategory(
  accessToken: string,
  request: CreateCategoryRequest,
) {
  return apiRequest<CategoryResponse>(
    "/api/store/categories",
    { method: "POST", headers: bearer(accessToken), body: request },
    storeApiBaseUrl(),
  );
}

export function updateCategory(
  accessToken: string,
  id: string,
  request: UpdateCategoryRequest,
) {
  return apiRequest<CategoryResponse>(
    `/api/store/categories/${encodeURIComponent(id)}`,
    { method: "PUT", headers: bearer(accessToken), body: request },
    storeApiBaseUrl(),
  );
}

export function deleteCategory(accessToken: string, id: string) {
  return apiRequest<null>(
    `/api/store/categories/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function buildBagFormData(
  request: (CreateBagRequest | UpdateBagRequest) & { status?: string },
): FormData {
  const formData = new FormData();
  formData.append("name", request.name);
  if (request.description) {
    formData.append("description", request.description);
  }
  if (request.imageUrl) {
    formData.append("imageUrl", request.imageUrl);
  }
  formData.append("originalPrice", String(request.originalPrice));
  formData.append("salePrice", String(request.salePrice));
  formData.append("quantityTotal", String(request.quantityTotal));
  if (request.status) {
    formData.append("status", request.status);
  }
  formData.append("pickupStartTime", request.pickupStartTime);
  formData.append("pickupEndTime", request.pickupEndTime);
  formData.append("expiryDate", request.expiryDate);

  if (request.categoryIds) {
    for (const categoryId of request.categoryIds) {
      formData.append("categoryIds", categoryId);
    }
  }

  if (request.image) {
    formData.append("image", request.image);
  }

  return formData;
}

export function createBag(
  accessToken: string,
  request: CreateBagRequest | FormData,
) {
  const body = request instanceof FormData ? request : buildBagFormData(request);

  return apiRequest<SurpriseBagResponse>(
    "/api/store/bags",
    { method: "POST", headers: bearer(accessToken), body },
    storeApiBaseUrl(),
  ).then(normalizeSurpriseBagResponse);
}

export async function listStoreBags(storeId: string) {
  const bags = await apiRequest<SurpriseBagResponse[]>(
    `/api/store/bags/store/${encodeURIComponent(storeId)}`,
    { method: "GET" },
    storeApiBaseUrl(),
  );
  // ponytail: the store-list response omits categories; remove these detail requests when the backend includes them.
  return Promise.all(bags.map((bag) => bag.categories.length
    ? normalizeSurpriseBagResponse(bag)
    : getBag(bag.id)));
}

export async function listAvailableStoreBags(
  storeId: string,
  now = Date.now(),
) {
  return filterAvailableBags(await listStoreBags(storeId), now);
}

function buildReviewQueryParams(filter?: ReviewFilterRequest) {
  const params = new URLSearchParams();
  if (filter?.page !== undefined) params.set("page", String(filter.page));
  if (filter?.pageSize !== undefined) params.set("pageSize", String(filter.pageSize));
  if (filter?.ratingScore !== undefined) params.set("ratingScore", String(filter.ratingScore));
  if (filter?.hasReply !== undefined) params.set("hasReply", String(filter.hasReply));
  if (filter?.search) params.set("search", filter.search);
  if (filter?.isReported !== undefined) params.set("isReported", String(filter.isReported));
  return params.toString();
}

export function createReview(
  accessToken: string,
  request: CreateReviewRequest,
) {
  return apiRequest<StoreReviewResponse>(
    "/api/store/reviews",
    { method: "POST", headers: bearer(accessToken), body: request },
    storeApiBaseUrl(),
  );
}

export function listStoreReviews(
  storeId: string,
  filterOrPage: ReviewFilterRequest | number = 1,
  pageSize = 50,
) {
  const query =
    typeof filterOrPage === "object"
      ? buildReviewQueryParams(filterOrPage)
      : buildReviewQueryParams({ page: filterOrPage, pageSize });

  return apiRequest<PagedResult<StoreReviewResponse>>(
    `/api/store/reviews/store/${encodeURIComponent(storeId)}${query ? `?${query}` : ""}`,
    { method: "GET" },
    storeApiBaseUrl(),
  );
}

export function listBagReviews(
  bagId: string,
  filterOrPage: ReviewFilterRequest | number = 1,
  pageSize = 50,
) {
  const query =
    typeof filterOrPage === "object"
      ? buildReviewQueryParams(filterOrPage)
      : buildReviewQueryParams({ page: filterOrPage, pageSize });

  return apiRequest<PagedResult<StoreReviewResponse>>(
    `/api/store/reviews/bag/${encodeURIComponent(bagId)}${query ? `?${query}` : ""}`,
    { method: "GET" },
    storeApiBaseUrl(),
  );
}

export function listMyStoreReviews(
  accessToken: string,
  filter?: ReviewFilterRequest,
) {
  const query = buildReviewQueryParams(filter);

  return apiRequest<PagedResult<StoreReviewResponse>>(
    `/api/store/reviews/store/me${query ? `?${query}` : ""}`,
    { method: "GET", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function replyToStoreReview(
  accessToken: string,
  reviewId: string,
  storeReply: string,
) {
  return apiRequest<void>(
    `/api/store/reviews/${encodeURIComponent(reviewId)}/reply`,
    {
      method: "PATCH",
      headers: bearer(accessToken),
      body: { storeReply },
    },
    storeApiBaseUrl(),
  );
}

export function deleteReviewReply(accessToken: string, reviewId: string) {
  return apiRequest<void>(
    `/api/store/reviews/${encodeURIComponent(reviewId)}/reply`,
    {
      method: "DELETE",
      headers: bearer(accessToken),
    },
    storeApiBaseUrl(),
  );
}

export function reportReview(accessToken: string, reviewId: string) {
  return apiRequest<void>(
    `/api/store/reviews/${encodeURIComponent(reviewId)}/report`,
    {
      method: "PATCH",
      headers: bearer(accessToken),
    },
    storeApiBaseUrl(),
  );
}

export function unreportReview(accessToken: string, reviewId: string) {
  return apiRequest<void>(
    `/api/store/reviews/${encodeURIComponent(reviewId)}/report`,
    {
      method: "DELETE",
      headers: bearer(accessToken),
    },
    storeApiBaseUrl(),
  );
}

export function listReportedReviews(
  accessToken: string,
  page = 1,
  pageSize = 20,
) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });

  return apiRequest<PagedResult<StoreReviewResponse>>(
    `/api/store/reviews/reported?${params.toString()}`,
    { method: "GET", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function deleteReview(accessToken: string, reviewId: string) {
  return apiRequest<void>(
    `/api/store/reviews/${encodeURIComponent(reviewId)}`,
    {
      method: "DELETE",
      headers: bearer(accessToken),
    },
    storeApiBaseUrl(),
  );
}

export function updateBag(
  accessToken: string,
  id: string,
  request: UpdateBagRequest | FormData,
) {
  const body = request instanceof FormData ? request : buildBagFormData(request);

  return apiRequest<SurpriseBagResponse>(
    `/api/store/bags/${encodeURIComponent(id)}`,
    { method: "PUT", headers: bearer(accessToken), body },
    storeApiBaseUrl(),
  ).then(normalizeSurpriseBagResponse);
}

export function deleteBag(accessToken: string, id: string) {
  return apiRequest<null>(
    `/api/store/bags/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function updateBagStatus(accessToken: string, id: string, status: string) {
  return apiRequest<null>(
    `/api/store/bags/${encodeURIComponent(id)}/status`,
    { method: "PATCH", headers: bearer(accessToken), body: { status } },
    storeApiBaseUrl(),
  );
}

export function getMyStore(accessToken: string) {
  return apiRequest<StoreProfileResponse>(
    "/api/store/stores/me",
    { method: "GET", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function updateStore(
  accessToken: string,
  id: string,
  request: UpdateStoreRequest,
) {
  return apiRequest<StoreProfileResponse>(
    `/api/store/stores/${encodeURIComponent(id)}`,
    { method: "PUT", headers: bearer(accessToken), body: request },
    storeApiBaseUrl(),
  );
}

export function uploadStoreAvatar(accessToken: string, file: File) {
  const formData = new FormData();
  formData.append("file", file);

  return apiRequest<StoreProfileResponse>(
    "/api/store/stores/me/avatar",
    { method: "POST", headers: bearer(accessToken), body: formData },
    storeApiBaseUrl(),
  );
}

export function verifyStore(accessToken: string, id: string) {
  return apiRequest<null>(
    `/api/store/stores/${encodeURIComponent(id)}/verify`,
    { method: "PATCH", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function rejectPendingStore(accessToken: string, id: string) {
  return apiRequest<null>(
    `/api/store/stores/${encodeURIComponent(id)}/reject`,
    { method: "DELETE", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function toggleStoreActive(accessToken: string, id: string) {
  return apiRequest<null>(
    `/api/store/stores/${encodeURIComponent(id)}/toggle-active`,
    { method: "PATCH", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function listMyCategorySuggestions(accessToken: string) {
  return apiRequest<CategorySuggestionResponse[]>(
    "/api/store/category-suggestions/me",
    { method: "GET", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function createCategorySuggestion(
  accessToken: string,
  request: CreateCategorySuggestionRequest,
) {
  return apiRequest<CategorySuggestionResponse>(
    "/api/store/category-suggestions",
    { method: "POST", headers: bearer(accessToken), body: request },
    storeApiBaseUrl(),
  );
}

export function listAllCategorySuggestions(accessToken: string) {
  return apiRequest<CategorySuggestionResponse[]>(
    "/api/store/category-suggestions",
    { method: "GET", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function listPendingCategorySuggestions(accessToken: string) {
  return apiRequest<CategorySuggestionResponse[]>(
    "/api/store/category-suggestions/pending",
    { method: "GET", headers: bearer(accessToken) },
    storeApiBaseUrl(),
  );
}

export function reviewCategorySuggestion(
  accessToken: string,
  id: string,
  request: ReviewCategorySuggestionRequest,
) {
  return apiRequest<CategorySuggestionResponse>(
    `/api/store/category-suggestions/${encodeURIComponent(id)}/review`,
    { method: "POST", headers: bearer(accessToken), body: request },
    storeApiBaseUrl(),
  );
}

