import { apiRequest } from "./config";
import type {
  ApiResponse,
  CreatePosSalePayload,
  CreateProductPayload,
  POSSaleRecord,
  POSSalesListResponse,
  PosPaymentMethod,
  ProductCategory,
  ProductRecord,
  ProductsListResponse,
  UpdateProductPayload,
} from "./types";

export const PRODUCT_CATEGORIES: readonly ProductCategory[] = [
  "Supplement",
  "Apparel",
  "Accessory",
  "Beverage",
];

export const POS_PAYMENT_METHODS: readonly PosPaymentMethod[] = ["UPI", "CASH", "CARD"];

export const fetchProducts = (params?: {
  category?: ProductCategory | "ALL";
  search?: string;
  activeOnly?: boolean;
  lowStockOnly?: boolean;
}) => {
  const searchParams = new URLSearchParams();
  if (params?.category && params.category !== "ALL") searchParams.set("category", params.category);
  if (params?.search) searchParams.set("search", params.search);
  if (params?.activeOnly !== undefined) searchParams.set("activeOnly", String(params.activeOnly));
  if (params?.lowStockOnly !== undefined) searchParams.set("lowStockOnly", String(params.lowStockOnly));
  const qs = searchParams.toString();
  return apiRequest<ApiResponse<ProductsListResponse>>(
    `/products${qs ? `?${qs}` : ""}`,
    {},
    "Failed to fetch store inventory"
  );
};

export const createProduct = (payload: CreateProductPayload) =>
  apiRequest<ApiResponse<ProductRecord>>(
    "/products",
    { method: "POST", body: payload },
    "Failed to create product"
  );

export const updateProduct = (id: string, payload: UpdateProductPayload) =>
  apiRequest<ApiResponse<ProductRecord>>(
    `/products/${id}`,
    { method: "PUT", body: payload },
    "Failed to update product"
  );

export const restockProduct = (id: string, qty: number) =>
  apiRequest<ApiResponse<ProductRecord>>(
    `/products/${id}/restock`,
    { method: "PATCH", body: { qty } },
    "Failed to restock product"
  );

export const createPosSale = (payload: CreatePosSalePayload) =>
  apiRequest<ApiResponse<POSSaleRecord>>(
    "/pos/sales",
    { method: "POST", body: payload },
    "Failed to complete POS checkout"
  );

export const fetchPosSales = (params?: {
  month?: string;
  paymentMethod?: PosPaymentMethod | "ALL";
  search?: string;
  limit?: number;
}) => {
  const searchParams = new URLSearchParams();
  if (params?.month) searchParams.set("month", params.month);
  if (params?.paymentMethod && params.paymentMethod !== "ALL") {
    searchParams.set("paymentMethod", params.paymentMethod);
  }
  if (params?.search) searchParams.set("search", params.search);
  if (params?.limit) searchParams.set("limit", String(params.limit));
  const qs = searchParams.toString();
  return apiRequest<ApiResponse<POSSalesListResponse>>(
    `/pos/sales${qs ? `?${qs}` : ""}`,
    {},
    "Failed to fetch POS sales history"
  );
};
