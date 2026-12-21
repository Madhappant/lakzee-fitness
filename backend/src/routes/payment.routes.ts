import { Router } from 'express';
import {
  approveUpiPayment,
  createMemberRenewalLink,
  createPaymentOrder,
  createPublicRenewalOrder,
  createPublicRenewalUpiIntent,
  createUpiIntent,
  downloadPaymentReceipt,
  downloadPublicRenewalReceipt,
  getPublicRenewalContext,
  getUpiConfig,
  handleRazorpayWebhook,
  listPayments,
  rejectUpiPayment,
  submitPublicRenewalUpiPayment,
  submitUpiPayment,
  verifyPayment,
  verifyPublicRenewalPayment,
} from '../controllers/payment.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import {
  createPaymentOrderBodySchema,
  createRenewalLinkBodySchema,
  createUpiIntentBodySchema,
  paymentListQuerySchema,
  publicRenewalOrderBodySchema,
  publicRenewalUpiIntentBodySchema,
  rejectUpiPaymentBodySchema,
  submitUpiPaymentBodySchema,
  verifyPaymentBodySchema,
} from '../validators/domain.schemas';

const router = Router();

// Public webhook endpoint (authenticated strictly via x-razorpay-signature HMAC over rawBody)
router.post('/webhook', handleRazorpayWebhook);

// Public signed one-click renewal links (authenticated strictly via HMAC-SHA256 token)
router.get('/renewal/:token', getPublicRenewalContext);
router.post(
  '/renewal/:token/create-order',
  validateRequest({ body: publicRenewalOrderBodySchema }),
  createPublicRenewalOrder
);
router.post(
  '/renewal/:token/verify',
  validateRequest({ body: verifyPaymentBodySchema }),
  verifyPublicRenewalPayment
);
router.post(
  '/renewal/:token/upi/intent',
  validateRequest({ body: publicRenewalUpiIntentBodySchema }),
  createPublicRenewalUpiIntent
);
router.post(
  '/renewal/:token/upi/submit',
  validateRequest({ body: submitUpiPaymentBodySchema }),
  submitPublicRenewalUpiPayment
);
router.get('/renewal/:token/receipt/:id', downloadPublicRenewalReceipt);

// Authenticated routes (Admin / Staff / Member)
router.use(requireAuth);

router.get(
  '/',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'STAFF', 'MEMBER']),
  validateRequest({ query: paymentListQuerySchema }),
  listPayments
);

router.get(
  '/upi/config',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'STAFF', 'MEMBER']),
  getUpiConfig
);

router.post(
  '/upi/intent',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'STAFF', 'MEMBER']),
  validateRequest({ body: createUpiIntentBodySchema }),
  createUpiIntent
);

router.post(
  '/upi/submit',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'STAFF', 'MEMBER']),
  validateRequest({ body: submitUpiPaymentBodySchema }),
  submitUpiPayment
);

router.post(
  '/upi/:id/approve',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'STAFF']),
  approveUpiPayment
);

router.post(
  '/upi/:id/reject',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'STAFF']),
  validateRequest({ body: rejectUpiPaymentBodySchema }),
  rejectUpiPayment
);

router.post(
  '/create-order',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'STAFF', 'MEMBER']),
  validateRequest({ body: createPaymentOrderBodySchema }),
  createPaymentOrder
);

router.post(
  '/verify',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'STAFF', 'MEMBER']),
  validateRequest({ body: verifyPaymentBodySchema }),
  verifyPayment
);

router.post(
  '/renewal-link/:memberId',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'STAFF']),
  validateRequest({ body: createRenewalLinkBodySchema }),
  createMemberRenewalLink
);

router.get(
  '/:id/receipt',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'STAFF', 'MEMBER']),
  downloadPaymentReceipt
);

export default router;
