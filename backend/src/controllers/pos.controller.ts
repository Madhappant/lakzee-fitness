import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { asyncHandler } from '../middlewares/error.middleware';
import { auditService } from '../services/audit.service';
import { posService } from '../services/pos.service';
import { sendSuccess } from '../utils/response';

export const getProducts = asyncHandler(async (req: AuthRequest, res: Response) => {
  const query = (req.validated?.query ?? req.query) as {
    category?: string;
    search?: string;
    activeOnly?: boolean;
    lowStockOnly?: boolean;
  };
  const result = await posService.listProducts(query, req.tenant);
  return sendSuccess(res, { data: result });
});

export const createProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const created = await posService.createProduct(req.body, req.user, req.tenant);

  auditService.record({
    branchId: created.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'PRODUCT_CREATED',
    targetId: created.id,
    ipAddress: req.ip,
    description: `Added store product "${created.name}" (${created.sku})`,
    metadata: {
      sku: created.sku,
      category: created.category,
      stockQty: created.stockQty,
      sellingPriceInPaise: created.sellingPriceInPaise,
    },
  });

  return sendSuccess(res, { statusCode: 201, data: created });
});

export const updateProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const updated = await posService.updateProduct(String(req.params.id), req.body, req.tenant);

  auditService.record({
    branchId: updated.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'PRODUCT_UPDATED',
    targetId: updated.id,
    ipAddress: req.ip,
    description: `Updated product "${updated.name}" (${updated.sku})`,
    metadata: {
      sku: updated.sku,
      stockQty: updated.stockQty,
      sellingPriceInPaise: updated.sellingPriceInPaise,
      isActive: updated.isActive,
    },
  });

  return sendSuccess(res, { data: updated });
});

export const restockProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const updated = await posService.restockProduct(
    String(req.params.id),
    Number(req.body.qty),
    req.tenant
  );

  auditService.record({
    branchId: updated.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'PRODUCT_RESTOCKED',
    targetId: updated.id,
    ipAddress: req.ip,
    description: `Restocked "${updated.name}" (+${req.body.qty} units -> ${updated.stockQty} in stock)`,
    metadata: {
      addedQty: Number(req.body.qty),
      stockQty: updated.stockQty,
    },
  });

  return sendSuccess(res, { data: updated });
});

export const createPosSale = asyncHandler(async (req: AuthRequest, res: Response) => {
  const sale = await posService.createSale(req.body, req.user, req.tenant);

  auditService.record({
    branchId: sale.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'POS_SALE_COMPLETED',
    targetId: sale.id,
    ipAddress: req.ip,
    description: `Completed POS sale ${sale.invoiceNumber} (${sale.paymentMethod})`,
    metadata: {
      invoiceNumber: sale.invoiceNumber,
      totalInPaise: sale.totalInPaise,
      totalCogsInPaise: sale.totalCogsInPaise,
      paymentMethod: sale.paymentMethod,
      itemCount: Array.isArray(sale.items) ? sale.items.length : 0,
    },
  });

  return sendSuccess(res, { statusCode: 201, data: sale });
});

export const getPosSales = asyncHandler(async (req: AuthRequest, res: Response) => {
  const query = (req.validated?.query ?? req.query) as {
    month?: string;
    paymentMethod?: string;
    search?: string;
    limit?: number;
  };
  const result = await posService.listSales(query, req.tenant);
  return sendSuccess(res, { data: result });
});
