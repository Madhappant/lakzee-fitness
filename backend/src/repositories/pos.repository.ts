import { PrismaClient } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError } from '../utils/errors';
import { assertBranchOwnership, buildBranchWhere, PRIMARY_BRANCH_ID, type TenantScope } from '../utils/tenant';

export interface ProductEntity {
  id: string;
  branchId: string | null;
  name: string;
  category: string;
  sku: string;
  costPriceInPaise: number;
  sellingPriceInPaise: number;
  stockQty: number;
  lowStockThreshold: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface POSSaleLineItem {
  productId: string;
  productName: string;
  sku: string;
  qty: number;
  unitCostInPaise: number;
  unitPriceInPaise: number;
  lineTotalInPaise: number;
}

export interface POSSaleEntity {
  id: string;
  branchId: string | null;
  invoiceNumber: string;
  memberId: string | null;
  customerName: string | null;
  items: POSSaleLineItem[];
  subtotalInPaise: number;
  discountInPaise: number;
  totalInPaise: number;
  totalCogsInPaise: number;
  paymentMethod: string;
  soldBy: string | null;
  soldAt: Date;
  createdAt: Date;
  member?: {
    id: string;
    memberId: string;
    user?: {
      firstName: string | null;
      lastName: string | null;
      email: string | null;
    } | null;
  } | null;
}

export interface TransactionalSaleDraft {
  branchId: string;
  memberId?: string;
  customerName?: string;
  discountInPaise: number;
  paymentMethod: string;
  soldBy: string;
  soldAt: Date;
  tenant?: TenantScope;
  aggregatedItems: Array<{ productId: string; qty: number }>;
  buildInvoiceNumber: (branchCode: string | null | undefined, year: number, sequenceNumber: number) => string;
  computeCalculation: (
    cartItems: Array<{ productId: string; qty: number }>,
    productMap: Map<string, ProductEntity>,
    discountInPaise: number,
    branchId: string
  ) => {
    lineItems: POSSaleLineItem[];
    subtotalInPaise: number;
    discountInPaise: number;
    totalInPaise: number;
    totalCogsInPaise: number;
  };
}

export class PosRepository {
  constructor(private readonly db: PrismaClient = prisma) {}

  listProducts(branchId: string | null | undefined, filters?: { category?: string; activeOnly?: boolean }) {
    const where: Record<string, unknown> = {
      ...buildBranchWhere(branchId),
    };
    if (filters?.category && filters.category !== 'ALL') {
      where.category = filters.category;
    }
    if (filters?.activeOnly) {
      where.isActive = true;
    }

    return this.db.product.findMany({
      where,
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    }) as Promise<ProductEntity[]>;
  }

  findProductById(id: string) {
    return this.db.product.findUnique({ where: { id } }) as Promise<ProductEntity | null>;
  }

  findProductByBranchSku(branchId: string, sku: string) {
    return this.db.product.findFirst({
      where: {
        branchId,
        sku,
      },
    }) as Promise<ProductEntity | null>;
  }

  createProduct(data: {
    branchId: string;
    name: string;
    category: string;
    sku: string;
    costPriceInPaise: number;
    sellingPriceInPaise: number;
    stockQty: number;
    lowStockThreshold: number;
    isActive: boolean;
  }) {
    return this.db.product.create({
      data: {
        ...data,
        branchId: data.branchId ?? PRIMARY_BRANCH_ID,
      },
    }) as Promise<ProductEntity>;
  }

  updateProduct(id: string, data: Partial<ProductEntity>) {
    return this.db.product.update({
      where: { id },
      data,
    }) as Promise<ProductEntity>;
  }

  restockProduct(id: string, qty: number) {
    return this.db.product.update({
      where: { id },
      data: {
        stockQty: { increment: qty },
      },
    }) as Promise<ProductEntity>;
  }

  async executeAtomicPosSale(draft: TransactionalSaleDraft): Promise<POSSaleEntity> {
    return this.db.$transaction(async (tx) => {
      const targetBranchId = draft.branchId || PRIMARY_BRANCH_ID;
      const productIds = draft.aggregatedItems.map((item) => item.productId);

      const products = (await tx.product.findMany({
        where: { id: { in: productIds } },
      })) as ProductEntity[];
      const productMap = new Map<string, ProductEntity>(products.map((p) => [p.id, p]));

      // Validate optional member belongs to this branch and resolve customer name fallback
      let resolvedCustomerName = draft.customerName?.trim() || 'Walk-in Customer';
      if (draft.memberId) {
        const member = await tx.memberProfile.findUnique({
          where: { id: draft.memberId },
          include: {
            user: {
              select: {
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        });
        if (!member) {
          throw new NotFoundError('Selected member profile was not found', 'MEMBER_NOT_FOUND');
        }
        assertBranchOwnership(member.branchId ?? PRIMARY_BRANCH_ID, draft.tenant ?? {
          branchId: targetBranchId,
          actorRole: 'ADMIN',
          isGlobalView: false,
        });
        if (!draft.customerName?.trim()) {
          const memberFullName = [member.user?.firstName, member.user?.lastName].filter(Boolean).join(' ').trim();
          resolvedCustomerName = memberFullName || member.memberId;
        }
      }

      const calculated = draft.computeCalculation(
        draft.aggregatedItems,
        productMap,
        draft.discountInPaise,
        targetBranchId
      );

      // Atomic guarded decrement per SKU inside the single DB transaction
      for (const line of calculated.lineItems) {
        const decremented = await tx.product.updateMany({
          where: {
            id: line.productId,
            stockQty: { gte: line.qty },
          },
          data: {
            stockQty: { decrement: line.qty },
          },
        });

        if (decremented.count === 0) {
          throw new AppError(
            `Insufficient stock for ${line.productName} (requested ${line.qty})`,
            400,
            'INSUFFICIENT_STOCK'
          );
        }
      }

      // Generate sequential per-branch invoice number for the sale year
      const branch = await tx.branch.findUnique({
        where: { id: targetBranchId },
        select: { code: true },
      });
      const saleYear = draft.soldAt.getUTCFullYear();
      const prefix = draft.buildInvoiceNumber(branch?.code, saleYear, 0).replace(/0000$/, '');
      let maxSeq = 0;
      if (typeof (tx.pOSSale as any).findFirst === 'function') {
        const latestSale = await tx.pOSSale.findFirst({
          where: {
            ...buildBranchWhere(targetBranchId),
            invoiceNumber: { startsWith: prefix },
          },
          orderBy: { invoiceNumber: 'desc' },
          select: { invoiceNumber: true },
        });
        if (latestSale?.invoiceNumber) {
          const parsed = Number.parseInt(latestSale.invoiceNumber.slice(prefix.length), 10);
          if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed;
        }
      } else {
        const existingInvoices = await tx.pOSSale.findMany({
          where: {
            ...buildBranchWhere(targetBranchId),
            invoiceNumber: { startsWith: prefix },
          },
          select: { invoiceNumber: true },
        });
        for (const row of existingInvoices) {
          const tail = row.invoiceNumber.slice(prefix.length);
          const parsed = Number.parseInt(tail, 10);
          if (Number.isFinite(parsed) && parsed > maxSeq) {
            maxSeq = parsed;
          }
        }
      }

      const invoiceNumber = draft.buildInvoiceNumber(branch?.code, saleYear, maxSeq + 1);

      let soldByLabel = draft.soldBy;
      if (draft.soldBy && draft.soldBy !== 'Staff') {
        const staffUser = await tx.user.findUnique({
          where: { id: draft.soldBy },
          select: { firstName: true, lastName: true, email: true },
        });
        if (staffUser) {
          const staffName = [staffUser.firstName, staffUser.lastName].filter(Boolean).join(' ').trim();
          soldByLabel = staffName || staffUser.email || draft.soldBy;
        }
      }

      const created = await tx.pOSSale.create({
        data: {
          branchId: targetBranchId,
          invoiceNumber,
          memberId: draft.memberId ?? null,
          customerName: resolvedCustomerName,
          items: calculated.lineItems as unknown as object,
          subtotalInPaise: calculated.subtotalInPaise,
          discountInPaise: calculated.discountInPaise,
          totalInPaise: calculated.totalInPaise,
          totalCogsInPaise: calculated.totalCogsInPaise,
          paymentMethod: draft.paymentMethod,
          soldBy: soldByLabel,
          soldAt: draft.soldAt,
        },
        include: {
          member: {
            select: {
              id: true,
              memberId: true,
              user: {
                select: {
                  firstName: true,
                  lastName: true,
                  email: true,
                },
              },
            },
          },
        },
      });

      return created as unknown as POSSaleEntity;
    });
  }

  listSales(
    branchId: string | null | undefined,
    filters: {
      monthStart?: Date;
      monthEnd?: Date;
      paymentMethod?: string;
      limit?: number;
    }
  ) {
    const where: Record<string, unknown> = {
      ...buildBranchWhere(branchId),
    };
    if (filters.monthStart && filters.monthEnd) {
      where.soldAt = {
        gte: filters.monthStart,
        lt: filters.monthEnd,
      };
    }
    if (filters.paymentMethod && filters.paymentMethod !== 'ALL') {
      where.paymentMethod = filters.paymentMethod;
    }

    return this.db.pOSSale.findMany({
      where,
      include: {
        member: {
          select: {
            id: true,
            memberId: true,
            user: {
              select: {
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: [{ soldAt: 'desc' }, { createdAt: 'desc' }],
      ...(filters.limit ? { take: filters.limit } : {}),
    }) as unknown as Promise<POSSaleEntity[]>;
  }
}

export const posRepository = new PosRepository();
