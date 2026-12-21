import {
  PosRepository,
  posRepository,
  type POSSaleEntity,
  type POSSaleLineItem,
  type ProductEntity,
} from '../repositories/pos.repository';
import { invalidateTenantCacheScopes } from '../utils/cache';
import { AppError, BadRequestError, NotFoundError } from '../utils/errors';
import {
  assertBranchOwnership,
  PRIMARY_BRANCH_ID,
  resolveWriteBranchId,
  type TenantScope,
} from '../utils/tenant';
import { normalizeMonthKey } from './trainer.service';

export interface CreateProductInput {
  name: string;
  category: 'Supplement' | 'Apparel' | 'Accessory' | 'Beverage';
  sku: string;
  costPriceInPaise: number;
  sellingPriceInPaise: number;
  stockQty?: number;
  lowStockThreshold?: number;
  isActive?: boolean;
  branchId?: string;
}

export interface UpdateProductInput {
  name?: string;
  category?: 'Supplement' | 'Apparel' | 'Accessory' | 'Beverage';
  sku?: string;
  costPriceInPaise?: number;
  sellingPriceInPaise?: number;
  stockQty?: number;
  lowStockThreshold?: number;
  isActive?: boolean;
}

export interface CreatePosSaleInput {
  memberId?: string;
  customerName?: string;
  items: Array<{ productId: string; qty: number }>;
  discountInPaise?: number;
  paymentMethod?: 'UPI' | 'CASH' | 'CARD';
  branchId?: string;
}

interface RequesterContext {
  id?: string;
  role?: string;
  branchId?: string | null;
}

export function normalizeSku(sku: string): string {
  return sku.trim().toUpperCase();
}

export function formatPosInvoiceNumber(
  branchCode: string | null | undefined,
  year: number,
  sequenceNumber: number
): string {
  const cleanCode = (branchCode || 'BR001').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'BR001';
  return `POS-${cleanCode}-${year}-${String(Math.max(0, Math.trunc(sequenceNumber))).padStart(4, '0')}`;
}

export function aggregateCartItems(
  items: Array<{ productId: string; qty: number }>
): Array<{ productId: string; qty: number }> {
  const grouped = new Map<string, number>();
  for (const item of items) {
    const productId = item.productId.trim();
    const qty = Math.trunc(item.qty);
    if (!productId || qty <= 0) {
      throw new BadRequestError('Each cart item must have a valid product and positive quantity');
    }
    grouped.set(productId, (grouped.get(productId) ?? 0) + qty);
  }
  return Array.from(grouped.entries()).map(([productId, qty]) => ({ productId, qty }));
}

/**
 * Pure server-side integer-paise POS calculation seam.
 * Ignores any client totals, guarantees exact COGS & subtotal math, and enforces stock availability.
 */
export function computePosSaleCalculation(
  cartItems: Array<{ productId: string; qty: number }>,
  productMap: Map<string, ProductEntity>,
  discountInPaise: number,
  targetBranchId: string
): {
  lineItems: POSSaleLineItem[];
  subtotalInPaise: number;
  discountInPaise: number;
  totalInPaise: number;
  totalCogsInPaise: number;
} {
  if (cartItems.length === 0) {
    throw new BadRequestError('Cart cannot be empty', 'EMPTY_CART');
  }

  const normalizedDiscount = Math.trunc(discountInPaise || 0);
  if (normalizedDiscount < 0) {
    throw new BadRequestError('Discount cannot be negative', 'INVALID_DISCOUNT');
  }

  const lineItems: POSSaleLineItem[] = [];
  let subtotalInPaise = 0;
  let totalCogsInPaise = 0;

  for (const cartItem of cartItems) {
    const product = productMap.get(cartItem.productId);
    if (!product) {
      throw new NotFoundError(`Product "${cartItem.productId}" was not found`, 'PRODUCT_NOT_FOUND');
    }
    if ((product.branchId ?? PRIMARY_BRANCH_ID) !== targetBranchId) {
      throw new AppError(
        `Product "${product.name}" belongs to another branch`,
        403,
        'BRANCH_ACCESS_DENIED'
      );
    }
    if (!product.isActive) {
      throw new BadRequestError(
        `Product "${product.name}" is inactive and cannot be sold`,
        'PRODUCT_INACTIVE'
      );
    }
    if (product.stockQty < cartItem.qty) {
      throw new AppError(
        `Insufficient stock for ${product.name} (available ${product.stockQty}, requested ${cartItem.qty})`,
        400,
        'INSUFFICIENT_STOCK'
      );
    }

    const unitCostInPaise = Math.trunc(product.costPriceInPaise);
    const unitPriceInPaise = Math.trunc(product.sellingPriceInPaise);
    const lineTotalInPaise = unitPriceInPaise * cartItem.qty;
    const lineCogsInPaise = unitCostInPaise * cartItem.qty;

    subtotalInPaise += lineTotalInPaise;
    totalCogsInPaise += lineCogsInPaise;

    lineItems.push({
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      qty: cartItem.qty,
      unitCostInPaise,
      unitPriceInPaise,
      lineTotalInPaise,
    });
  }

  if (normalizedDiscount > subtotalInPaise) {
    throw new BadRequestError(
      'Discount cannot exceed sale subtotal',
      'DISCOUNT_EXCEEDS_SUBTOTAL'
    );
  }

  return {
    lineItems,
    subtotalInPaise,
    discountInPaise: normalizedDiscount,
    totalInPaise: subtotalInPaise - normalizedDiscount,
    totalCogsInPaise,
  };
}

export class PosService {
  constructor(private readonly repo: PosRepository = posRepository) {}

  async listProducts(
    filters: {
      category?: string;
      search?: string;
      activeOnly?: boolean;
      lowStockOnly?: boolean;
    },
    tenant?: TenantScope
  ) {
    const branchId = tenant?.isGlobalView ? null : (tenant?.branchId ?? PRIMARY_BRANCH_ID);
    let products = await this.repo.listProducts(branchId, {
      category: filters.category,
      activeOnly: filters.activeOnly,
    });

    if (filters.search) {
      const q = filters.search.trim().toLowerCase();
      products = products.filter(
        (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
      );
    }

    const totalProducts = products.length;
    const lowStockCount = products.filter((p) => p.isActive && p.stockQty > 0 && p.stockQty <= p.lowStockThreshold).length;
    const outOfStockCount = products.filter((p) => p.isActive && p.stockQty <= 0).length;
    const inventoryValueInPaise = products
      .filter((p) => p.isActive)
      .reduce((sum, p) => sum + p.costPriceInPaise * p.stockQty, 0);

    if (filters.lowStockOnly) {
      products = products.filter((p) => p.stockQty <= p.lowStockThreshold);
    }

    return {
      products,
      summary: {
        totalProducts,
        lowStockCount,
        outOfStockCount,
        inventoryValueInPaise,
      },
    };
  }

  async createProduct(input: CreateProductInput, requester?: RequesterContext, tenant?: TenantScope) {
    const branchId = resolveWriteBranchId({
      userRole: requester?.role,
      userBranchId: requester?.branchId,
      requestedBranchId: input.branchId ?? tenant?.branchId,
    });
    const sku = normalizeSku(input.sku);
    const existing = await this.repo.findProductByBranchSku(branchId, sku);
    if (existing) {
      throw new AppError(`SKU "${sku}" already exists in this branch`, 409, 'DUPLICATE_SKU');
    }

    const created = await this.repo.createProduct({
      branchId,
      name: input.name.trim(),
      category: input.category,
      sku,
      costPriceInPaise: Math.trunc(input.costPriceInPaise),
      sellingPriceInPaise: Math.trunc(input.sellingPriceInPaise),
      stockQty: Math.trunc(input.stockQty ?? 0),
      lowStockThreshold: Math.trunc(input.lowStockThreshold ?? 5),
      isActive: input.isActive ?? true,
    });

    invalidateTenantCacheScopes(branchId, 'products', 'reports', 'dashboard');
    return created;
  }

  async updateProduct(id: string, input: UpdateProductInput, tenant?: TenantScope) {
    const existing = await this.repo.findProductById(id);
    if (!existing) {
      throw new NotFoundError('Product not found', 'PRODUCT_NOT_FOUND');
    }
    const effectiveBranchId = existing.branchId ?? PRIMARY_BRANCH_ID;
    assertBranchOwnership(effectiveBranchId, tenant);

    const nextSku = input.sku !== undefined ? normalizeSku(input.sku) : undefined;
    if (nextSku && nextSku !== existing.sku) {
      const duplicate = await this.repo.findProductByBranchSku(effectiveBranchId, nextSku);
      if (duplicate && duplicate.id !== existing.id) {
        throw new AppError(`SKU "${nextSku}" already exists in this branch`, 409, 'DUPLICATE_SKU');
      }
    }

    const updated = await this.repo.updateProduct(id, {
      ...(input.name !== undefined && { name: input.name.trim() }),
      ...(input.category !== undefined && { category: input.category }),
      ...(nextSku !== undefined && { sku: nextSku }),
      ...(input.costPriceInPaise !== undefined && { costPriceInPaise: Math.trunc(input.costPriceInPaise) }),
      ...(input.sellingPriceInPaise !== undefined && {
        sellingPriceInPaise: Math.trunc(input.sellingPriceInPaise),
      }),
      ...(input.stockQty !== undefined && { stockQty: Math.trunc(input.stockQty) }),
      ...(input.lowStockThreshold !== undefined && {
        lowStockThreshold: Math.trunc(input.lowStockThreshold),
      }),
      ...(input.isActive !== undefined && { isActive: input.isActive }),
    });

    invalidateTenantCacheScopes(effectiveBranchId, 'products', 'reports', 'dashboard');
    return updated;
  }

  async restockProduct(id: string, qty: number, tenant?: TenantScope) {
    const existing = await this.repo.findProductById(id);
    if (!existing) {
      throw new NotFoundError('Product not found', 'PRODUCT_NOT_FOUND');
    }
    const effectiveBranchId = existing.branchId ?? PRIMARY_BRANCH_ID;
    assertBranchOwnership(effectiveBranchId, tenant);

    const updated = await this.repo.restockProduct(id, Math.trunc(qty));
    invalidateTenantCacheScopes(effectiveBranchId, 'products', 'reports', 'dashboard');
    return updated;
  }

  async createSale(input: CreatePosSaleInput, requester?: RequesterContext, tenant?: TenantScope) {
    const branchId = resolveWriteBranchId({
      userRole: requester?.role,
      userBranchId: requester?.branchId,
      requestedBranchId: input.branchId ?? tenant?.branchId,
    });

    const aggregatedItems = aggregateCartItems(input.items);
    const soldBy = requester?.id || 'Staff';

    const effectiveTenant: TenantScope = {
      branchId: tenant?.isGlobalView ? branchId : (tenant?.branchId ?? branchId),
      actorRole: requester?.role ?? tenant?.actorRole ?? 'ADMIN',
      isGlobalView: Boolean(tenant?.isGlobalView),
    };

    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const sale = await this.repo.executeAtomicPosSale({
          branchId,
          memberId: input.memberId,
          customerName: input.customerName,
          discountInPaise: input.discountInPaise ?? 0,
          paymentMethod: input.paymentMethod ?? 'UPI',
          soldBy,
          soldAt: new Date(),
          tenant: effectiveTenant,
          aggregatedItems,
          buildInvoiceNumber: formatPosInvoiceNumber,
          computeCalculation: computePosSaleCalculation,
        });

        invalidateTenantCacheScopes(branchId, 'products', 'reports', 'dashboard');
        return sale;
      } catch (err: any) {
        if (err?.code === 'P2002' && attempt < 2) {
          lastError = err;
          continue;
        }
        throw err;
      }
    }

    throw lastError;
  }

  async listSales(
    filters: {
      month?: string;
      paymentMethod?: string;
      search?: string;
      limit?: number;
    },
    tenant?: TenantScope
  ) {
    const branchId = tenant?.isGlobalView ? null : (tenant?.branchId ?? PRIMARY_BRANCH_ID);
    const range = filters.month ? normalizeMonthKey(filters.month) : null;

    let sales = await this.repo.listSales(branchId, {
      monthStart: range?.monthStart,
      monthEnd: range?.monthEnd,
      paymentMethod: filters.paymentMethod,
      limit: filters.limit,
    });

    if (filters.search) {
      const q = filters.search.trim().toLowerCase();
      sales = sales.filter((s) => {
        const invoiceMatch = s.invoiceNumber.toLowerCase().includes(q);
        const customerMatch = (s.customerName || '').toLowerCase().includes(q);
        const memberIdMatch = (s.member?.memberId || '').toLowerCase().includes(q);
        const itemMatch = Array.isArray(s.items)
          ? s.items.some(
              (item) =>
                (item.productName || '').toLowerCase().includes(q) ||
                (item.sku || '').toLowerCase().includes(q)
            )
          : false;
        return invoiceMatch || customerMatch || memberIdMatch || itemMatch;
      });
    }

    const summary = sales.reduce(
      (acc, sale) => {
        acc.salesCount += 1;
        acc.revenueInPaise += Number(sale.totalInPaise || 0);
        acc.cogsInPaise += Number(sale.totalCogsInPaise || 0);
        acc.grossProfitInPaise += Number(sale.totalInPaise || 0) - Number(sale.totalCogsInPaise || 0);
        return acc;
      },
      { salesCount: 0, revenueInPaise: 0, cogsInPaise: 0, grossProfitInPaise: 0 }
    );

    return {
      sales,
      summary,
      month: range?.month ?? null,
    };
  }
}

export const posService = new PosService();
