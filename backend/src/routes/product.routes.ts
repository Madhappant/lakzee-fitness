import { Router } from 'express';
import {
  createProduct,
  getProducts,
  restockProduct,
  updateProduct,
} from '../controllers/pos.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import {
  createProductBodySchema,
  productListQuerySchema,
  restockProductBodySchema,
  updateProductBodySchema,
} from '../validators/domain.schemas';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  requireRole(['ADMIN', 'RECEPTIONIST', 'STAFF']),
  validateRequest({ query: productListQuerySchema }),
  getProducts
);

router.post(
  '/',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN']),
  validateRequest({ body: createProductBodySchema }),
  createProduct
);

router.put(
  '/:id',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN']),
  validateRequest({ body: updateProductBodySchema }),
  updateProduct
);

router.patch(
  '/:id/restock',
  requireRole(['ADMIN', 'RECEPTIONIST', 'STAFF']),
  validateRequest({ body: restockProductBodySchema }),
  restockProduct
);

export default router;
