import { z } from 'zod';
import { isValidE164Phone } from '../services/notifications/e164';
import { isValidUpiVpa, isValidUtrNumber, normalizeUtrNumber } from '../services/payments/upi.utils';

const booleanInputSchema = z.preprocess((v) => {
  if (v === true || v === 'true') return true;
  if (v === false || v === 'false') return false;
  return v;
}, z.boolean());

const e164WhatsappSchema = z.preprocess(
  (v) => (typeof v === 'string' && !v.trim() ? undefined : typeof v === 'string' ? v.trim().replace(/[\s\-().]+/g, '') : v),
  z
    .string()
    .refine((val) => isValidE164Phone(val), {
      message: 'WhatsApp number must be in E.164 format (e.g., +919876543210)',
    })
    .optional()
);

// --- Authentication ---
export const registerBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(6),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
});

export const loginBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const requestOtpBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export const resetPasswordBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  otp: z.string().trim().length(6),
  newPassword: z.string().min(6),
});

export const requestPhoneOtpBodySchema = z.object({
  email: z.string().trim().toLowerCase().email().optional(),
  newPhone: z.string().trim().min(5),
});

export const verifyPhoneOtpBodySchema = z.object({
  email: z.string().trim().toLowerCase().email().optional(),
  otp: z.string().trim().length(6),
});

// --- Branches ---
export const createBranchBodySchema = z.object({
  name: z.string().trim().min(2, 'Branch name must be at least 2 characters').max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/, 'Branch code must be alphanumeric with dashes/underscores')
    .optional(),
  location: z.string().trim().min(2, 'Location is required').max(200),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

export const updateBranchBodySchema = createBranchBodySchema.partial();

// --- Members ---
export const createMemberBodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(6),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  branchId: z.string().trim().min(1).optional(),
  phone: z.string().trim().optional(),
  whatsappNumber: e164WhatsappSchema,
  notificationsEnabled: booleanInputSchema.optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  dob: z.string().optional(),
  heightCm: z
    .preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().finite().min(50).max(280).optional()),
  bloodGroup: z.string().trim().optional(),
  address: z.string().trim().optional(),
  emergencyContact: z.string().trim().optional(),
});

export const updateMemberBodySchema = z.object({
  memberId: z.string().trim().min(1).optional(),
  branchId: z.string().trim().min(1).optional(),
  firstName: z.string().trim().min(1).optional(),
  lastName: z.string().trim().min(1).optional(),
  phone: z.string().trim().optional(),
  whatsappNumber: z
    .union([
      z.literal('').transform(() => null),
      z.null(),
      z
        .string()
        .trim()
        .transform((val) => val.replace(/[\s\-().]+/g, ''))
        .refine((val) => isValidE164Phone(val), {
          message: 'WhatsApp number must be in E.164 format (e.g., +919876543210)',
        }),
    ])
    .optional(),
  notificationsEnabled: booleanInputSchema.optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  password: z.string().min(6).optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  dob: z.string().optional(),
  heightCm: z
    .union([
      z.literal('').transform(() => null),
      z.null(),
      z.coerce.number().finite().min(50).max(280),
    ])
    .optional(),
  bloodGroup: z.string().trim().optional(),
  address: z.string().trim().optional(),
  emergencyContact: z.string().trim().optional(),
});

export const memberSortQuerySchema = z.object({
  sort: z.enum(['asc', 'desc', 'latest']).optional(),
  branchId: z.string().trim().min(1).optional(),
  cursor: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

// --- Plans & Subscriptions & Expenses ---
export const createPlanBodySchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().optional(),
  price: z.coerce.number().finite().min(0),
  durationDays: z.coerce.number().int().min(1),
  gstPercentage: z.coerce.number().finite().min(0).max(100).optional(),
  isActive: z.boolean().optional(),
});

export const updatePlanBodySchema = createPlanBodySchema.partial();

export const createSubscriptionBodySchema = z.object({
  memberId: z.string().trim().min(1),
  planId: z.string().trim().min(1),
  startDate: z.string().refine((s) => !isNaN(Date.parse(s)), 'Invalid startDate'),
  status: z.enum(['ACTIVE', 'EXPIRED', 'FROZEN', 'CANCELLED']).optional(),
  paymentStatus: z.enum(['PAID', 'PENDING']).default('PAID'),
  paymentMethod: z.enum(['CASH', 'UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'SPLIT']).default('CASH'),
  balanceAmount: z.preprocess(
    (v) => (v === '' || v === undefined ? 0 : Number(v)),
    z.number().min(0)
  ).default(0),
});

export const updateSubscriptionBodySchema = z.object({
  status: z.enum(['ACTIVE', 'EXPIRED', 'FROZEN', 'CANCELLED']).optional(),
  paymentStatus: z.enum(['PAID', 'PENDING']).optional(),
  paymentMethod: z.enum(['CASH', 'UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'SPLIT']).optional(),
  startDate: z.string().refine((s) => !s || !isNaN(Date.parse(s)), 'Invalid startDate').optional(),
  planId: z.string().trim().min(1).optional(),
  balanceAmount: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : Number(v)),
    z.number().min(0).optional()
  ),
});

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity & Water',
  'Equipment Maintenance',
  'Marketing',
  'Cleaning & Supplies',
  'Software & Internet',
  'Other',
  // Legacy uppercase enum values preserved for backwards compatibility
  'SALARY',
  'MAINTENANCE',
  'RENT',
  'WATER',
  'ELECTRICITY',
  'CLEANING',
  'OTHER',
] as const;

const expenseBaseFields = z.object({
  title: z.string().trim().min(1, 'Title is required').max(150),
  category: z.enum(EXPENSE_CATEGORIES).default('Other'),
  amount: z.coerce.number().finite().min(0, 'Amount must be non-negative').optional(),
  amountInPaise: z.coerce.number().int().min(0, 'Amount must be non-negative').max(500_000_000).optional(),
  date: z.string().refine((s) => !s || !isNaN(Date.parse(s)), 'Invalid date').optional(),
  expenseDate: z.string().refine((s) => !s || !isNaN(Date.parse(s)), 'Invalid expenseDate').optional(),
  paymentMethod: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CREDIT_CARD', 'CARD']).default('CASH'),
  isRecurring: booleanInputSchema.default(false),
  notes: z.string().trim().max(1000).optional(),
});

export const createExpenseBodySchema = expenseBaseFields.refine(
  (data) => data.amount !== undefined || data.amountInPaise !== undefined,
  {
    message: 'Amount or amountInPaise is required',
    path: ['amount'],
  }
);

export const updateExpenseBodySchema = expenseBaseFields.partial();

export const expenseListQuerySchema = z.object({
  month: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine(
      (val) => !val || /^\d{4}-(0[1-9]|1[0-2])$/.test(val) || /^(0?[1-9]|1[0-2])$/.test(val),
      { message: 'month must use YYYY-MM or 1-12 format' }
    ),
  year: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.coerce.number().int().min(2000).max(2100).optional()),
  category: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(80).optional()),
});

// --- Attendance ---
export const attendanceScanBodySchema = z
  .object({
    lakzeeId: z.string().trim().min(1).max(300).optional(),
    qrToken: z.string().trim().min(1).max(300).optional(),
    memberId: z.string().trim().min(1).max(300).optional(),
    identifier: z.string().trim().min(1).max(300).optional(),
  })
  .refine(
    (data) => Boolean(data.lakzeeId || data.qrToken || data.memberId || data.identifier),
    {
      message: 'Member ID or QR code is required',
      path: ['lakzeeId'],
    }
  );

export const attendanceListQuerySchema = z.object({
  start: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), { message: 'Invalid start date' }),
  end: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), { message: 'Invalid end date' }),
  tzOffset: z.coerce.number().int().min(-840).max(840).optional(),
});

// --- Diet & Workout Routines ---
export const dietPlanBodySchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  notes: z.string().trim().max(2000).optional(),
  mealsData: z.union([z.record(z.string(), z.string()), z.string()]),
});

export const workoutRoutineBodySchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  notes: z.string().trim().max(2000).optional(),
  exercisesData: z.union([z.record(z.string(), z.string()), z.string()]),
});

// --- Studio: Staff, Settings, Announcements, Contact, AI ---
export const assignStaffRoleBodySchema = z.object({
  userId: z.string().trim().min(1),
  role: z.enum(['SUPER_ADMIN', 'BRANCH_ADMIN', 'ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF']),
  branchId: z.string().trim().min(1).optional(),
});

const optionalUpiVpaSchema = z.preprocess(
  (v) => (typeof v === 'string' && !v.trim() ? null : typeof v === 'string' ? v.trim() : v),
  z
    .string()
    .refine((val) => isValidUpiVpa(val), {
      message: 'Invalid UPI ID format (expected example@bankhandle)',
    })
    .nullable()
    .optional()
);

const optionalQrImageUrlSchema = z.preprocess(
  (v) => (typeof v === 'string' && !v.trim() ? null : typeof v === 'string' ? v.trim() : v),
  z.string().max(2000).nullable().optional()
);

export const updateSettingsBodySchema = z.object({
  gymName: z.string().trim().min(1).max(150).optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  branch: z.string().trim().max(150).nullable().optional(),
  workingHours: z.string().trim().max(150).nullable().optional(),
  gstNumber: z.string().trim().max(50).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  contactEmail: z.string().trim().email().or(z.literal('')).nullable().optional(),
  contactPhone: z.string().trim().max(30).nullable().optional(),
  whatsappRemindersEnabled: booleanInputSchema.optional(),
  emailRemindersEnabled: booleanInputSchema.optional(),
  reminderMilestones: z
    .string()
    .trim()
    .regex(/^(0|1|3|7)(,(0|1|3|7))*$/, 'Milestones must be comma-separated values from 7,3,1,0')
    .optional(),
  onlinePaymentMode: z.enum(['UPI_DIRECT', 'RAZORPAY', 'BOTH']).optional(),
  upiId: optionalUpiVpaSchema,
  upiPayeeName: z.string().trim().max(120).nullable().optional(),
  upiQrImageUrl: optionalQrImageUrlSchema,
  secondaryUpiId: optionalUpiVpaSchema,
  secondaryUpiPayeeName: z.string().trim().max(120).nullable().optional(),
  secondaryUpiQrImageUrl: optionalQrImageUrlSchema,
});

// --- Notifications & Expiry Reminder Automation ---
export const notificationLogsQuerySchema = z.object({
  status: z.enum(['SENT', 'FAILED', 'SKIPPED']).optional(),
  channel: z.enum(['WHATSAPP', 'EMAIL']).optional(),
  branchId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

// --- Online Payments, Razorpay & Direct UPI QR ---
export const createPaymentOrderBodySchema = z.object({
  memberId: z.string().trim().min(1).optional(),
  planId: z.string().trim().min(1, 'Plan ID is required'),
});

export const createUpiIntentBodySchema = createPaymentOrderBodySchema.extend({
  accountSlot: z.enum(['PRIMARY', 'SECONDARY']).optional(),
});

export const verifyPaymentBodySchema = z.object({
  razorpay_order_id: z.string().trim().min(1, 'razorpay_order_id is required'),
  razorpay_payment_id: z.string().trim().min(1, 'razorpay_payment_id is required'),
  razorpay_signature: z.string().trim().min(1, 'razorpay_signature is required'),
  method: z.string().trim().max(32).optional(),
});

export const submitUpiPaymentBodySchema = z.object({
  memberId: z.string().trim().min(1).optional(),
  planId: z.string().trim().min(1, 'Plan ID is required'),
  utrNumber: z.preprocess(
    (v) => normalizeUtrNumber(v),
    z.string().refine((val) => isValidUtrNumber(val), {
      message: 'Enter a valid 8-30 character UPI Reference / 12-digit UTR Number',
    })
  ),
  upiAccountUsed: z.enum(['PRIMARY', 'SECONDARY']).optional(),
  notes: z.string().trim().max(300).optional(),
});

export const rejectUpiPaymentBodySchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason must be at least 3 characters').max(300),
});

export const paymentListQuerySchema = z.object({
  status: z
    .enum(['CREATED', 'PENDING_VERIFICATION', 'CAPTURED', 'FAILED', 'REFUNDED', 'COMPLETED', 'ALL'])
    .optional(),
  method: z.string().trim().max(32).optional(),
  branchId: z.string().trim().min(1).optional(),
  memberId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const createRenewalLinkBodySchema = z.object({
  planId: z.string().trim().min(1).optional(),
  ttlHours: z.coerce.number().int().min(1).max(168).optional(),
});

export const publicRenewalOrderBodySchema = z.object({
  planId: z.string().trim().min(1, 'Plan ID is required'),
});

export const publicRenewalUpiIntentBodySchema = publicRenewalOrderBodySchema.extend({
  accountSlot: z.enum(['PRIMARY', 'SECONDARY']).optional(),
});

export const sendManualReminderBodySchema = z.object({
  memberId: z.string().trim().min(1, 'Member ID is required'),
  channels: z.array(z.enum(['WHATSAPP', 'EMAIL'])).min(1).max(2).optional(),
  milestone: z.enum(['7_DAYS', '3_DAYS', '1_DAY', 'EXPIRED']).optional(),
  dryRun: booleanInputSchema.optional(),
});

export const runRemindersBodySchema = z.object({
  branchId: z.string().trim().min(1).optional(),
  dryRun: booleanInputSchema.optional(),
});

export const createAnnouncementBodySchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(100),
  message: z.string().trim().min(1, 'Message is required').max(1000),
});

export const contactInquiryBodySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  phone: z.string().trim().min(5, 'Valid phone number is required').max(30),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  goal: z.string().trim().min(1, 'Fitness goal is required').max(50),
  message: z.string().trim().max(1000).optional().or(z.literal('')),
});

const safeAiMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1, 'Message content cannot be empty').max(4000, 'Message too long'),
});

export const aiChatBodySchema = z.object({
  messages: z.array(safeAiMessageSchema).min(1, 'Invalid messages array').max(50, 'Invalid messages array'),
  model: z.string().trim().max(120).optional(),
});

export const aiVoiceBodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1, 'Message content cannot be empty').max(1000, 'Message too long'),
      })
    )
    .min(1, 'Invalid messages array')
    .max(12, 'Invalid messages array'),
});

// --- Client Observability & Web Vitals Telemetry ---
export const clientTelemetryBodySchema = z.object({
  type: z.enum(['web-vital', 'error']),
  name: z.enum(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']).optional(),
  value: z.number().finite().min(0).max(120000).optional(),
  rating: z.enum(['good', 'needs-improvement', 'poor']).optional(),
  route: z.string().trim().max(200).optional(),
  message: z.string().trim().max(500).optional(),
  stack: z.string().max(4000).optional(),
  componentStack: z.string().max(2000).optional(),
});

// --- Exercises & Member Workout Assignments ---
export const exerciseMuscleGroupEnum = z.enum([
  'Chest',
  'Back',
  'Legs',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Core',
  'Full Body',
]);

export const exerciseEquipmentEnum = z.enum([
  'Barbell',
  'Dumbbell',
  'Cable',
  'Machine',
  'Bodyweight',
  'Kettlebell',
]);

export const exerciseEraEnum = z.enum([
  'Classic Foundational',
  'Golden Era',
  'Modern Biomechanical',
  'Modern Functional',
]);

export const exerciseDifficultyEnum = z.enum([
  'Beginner',
  'Intermediate',
  'Advanced',
]);

export const exerciseQuerySchema = z.object({
  muscleGroup: exerciseMuscleGroupEnum.optional(),
  equipment: exerciseEquipmentEnum.optional(),
  era: exerciseEraEnum.optional(),
  search: z.string().trim().max(120).optional(),
});

export const createExerciseBodySchema = z.object({
  name: z.string().trim().min(2, 'Exercise name is required').max(120),
  muscleGroup: exerciseMuscleGroupEnum,
  equipment: exerciseEquipmentEnum,
  era: exerciseEraEnum,
  difficulty: exerciseDifficultyEnum.default('Intermediate'),
  defaultSets: z.coerce.number().int().min(1).max(20).default(3),
  defaultReps: z.string().trim().min(1, 'Default reps required').max(40),
  formCue: z.string().trim().min(4, 'Form cue is required').max(500),
});

export const memberWorkoutDayExerciseSchema = z.object({
  exerciseId: z.string().trim().min(1, 'Exercise ID is required'),
  sets: z.coerce.number().int().min(1).max(20),
  reps: z.string().trim().min(1, 'Reps required').max(40),
  restSeconds: z.coerce.number().int().min(0).max(900).optional(),
  supersetGroup: z.string().trim().max(12).optional(),
  supersetRestSeconds: z.coerce.number().int().min(0).max(300).optional(),
  backupExerciseId: z.string().trim().max(80).optional(),
  targetRpe: z.coerce.number().finite().min(5).max(10).optional(),
  targetRir: z.coerce.number().int().min(0).max(5).optional(),
  perSide: booleanInputSchema.optional(),
  notes: z.string().trim().max(300).optional(),
});

export const memberWorkoutDaySchema = z.object({
  dayName: z.string().trim().min(1, 'Day name is required').max(60),
  dayNote: z.string().trim().max(500).optional(),
  exercises: z.array(memberWorkoutDayExerciseSchema).max(30),
});

export const putMemberWorkoutBodySchema = z.object({
  planTitle: z.string().trim().min(2, 'Plan title is required').max(120),
  routineNote: z.string().trim().max(1000).optional(),
  assignedDays: z.array(memberWorkoutDaySchema).min(1, 'At least one workout day is required').max(14),
});

// --- Body Progress Tracker & Measurement Analytics ---
const optionalFiniteMetric = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce
      .number()
      .finite()
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must be at most ${max}`)
      .optional()
  );

export const logBodyProgressBodySchema = z.object({
  recordedAt: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'recordedAt must be a valid date',
    }),
  weightKg: z.coerce
    .number()
    .finite()
    .min(20, 'Weight must be at least 20 kg')
    .max(350, 'Weight must be at most 350 kg'),
  bodyFatPercent: optionalFiniteMetric(3, 60, 'Body fat %'),
  chestCm: optionalFiniteMetric(30, 250, 'Chest (cm)'),
  armCm: optionalFiniteMetric(12, 100, 'Arm (cm)'),
  waistCm: optionalFiniteMetric(35, 250, 'Waist (cm)'),
  heightCm: optionalFiniteMetric(50, 280, 'Height (cm)'),
  notes: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(500).optional()),
});

// --- Nutrition Food Library & Member Diet Charts ---
export const foodCategoryEnum = z.enum([
  'Protein',
  'Carbs',
  'Healthy Fats',
  'Vegetables',
  'Supplements',
  'Beverages',
]);

export const foodDietTypeEnum = z.enum([
  'Veg',
  'Eggetarian',
  'Non-Veg',
  'Vegan',
]);

export const dietGoalEnum = z.enum([
  'Bulking',
  'Cutting',
  'Maintenance',
  'Body Recomp',
]);

export const foodQuerySchema = z.object({
  category: foodCategoryEnum.optional(),
  dietType: foodDietTypeEnum.optional(),
  search: z.string().trim().max(120).optional(),
});

export const createFoodBodySchema = z.object({
  name: z.string().trim().min(2, 'Food name is required').max(120),
  category: foodCategoryEnum,
  servingSize: z.string().trim().min(1, 'Serving size is required').max(60),
  calories: z.coerce.number().finite().min(0, 'Calories cannot be negative').max(3000),
  proteinG: z.coerce.number().finite().min(0, 'Protein cannot be negative').max(300),
  carbsG: z.coerce.number().finite().min(0, 'Carbs cannot be negative').max(400),
  fatsG: z.coerce.number().finite().min(0, 'Fats cannot be negative').max(300),
  dietType: foodDietTypeEnum,
});

export const dietMealItemInputSchema = z.object({
  foodId: z.string().trim().min(1, 'Food ID is required'),
  servings: z.coerce
    .number()
    .finite()
    .min(0.1, 'Servings must be at least 0.1')
    .max(50, 'Servings cannot exceed 50'),
  foodName: z.string().trim().max(140).optional(),
  servingSize: z.string().trim().max(80).optional(),
  calories: z.coerce.number().finite().min(0).optional(),
  proteinG: z.coerce.number().finite().min(0).optional(),
  carbsG: z.coerce.number().finite().min(0).optional(),
  fatsG: z.coerce.number().finite().min(0).optional(),
});

export const dietMealSlotInputSchema = z.object({
  slotName: z.string().trim().min(1, 'Meal slot name is required').max(60),
  time: z.string().trim().min(1, 'Meal time is required').max(30),
  items: z.array(dietMealItemInputSchema).max(40),
  notes: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(400).optional()),
});

export const putMemberDietBodySchema = z.object({
  planTitle: z.string().trim().min(2, 'Diet plan title is required').max(140),
  goal: dietGoalEnum,
  dietPreference: foodDietTypeEnum,
  targetCalories: z.coerce.number().int().min(500, 'Target calories must be >= 500').max(10000),
  targetProteinG: z.coerce.number().finite().min(10, 'Target protein must be >= 10g').max(600),
  targetCarbsG: z.coerce.number().finite().min(0).max(1200),
  targetFatsG: z.coerce.number().finite().min(5, 'Target fats must be >= 5g').max(400),
  waterTargetLiters: z.coerce.number().finite().min(0.5).max(15).default(3.5),
  meals: z.array(dietMealSlotInputSchema).min(1, 'At least one meal slot is required').max(12),
  supplementsNote: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(800).optional()),
});

// --- Trainer Management, PT Sessions & Monthly Commission Engine ---
export const trainerCommissionModelEnum = z.enum([
  'PERCENTAGE_OF_PT',
  'FLAT_PER_SESSION',
  'HYBRID',
]);

export const trainerStatusEnum = z.enum(['ACTIVE', 'INACTIVE']);

export const ptSessionStatusEnum = z.enum(['COMPLETED', 'NO_SHOW', 'CANCELLED']);

export const payoutMethodEnum = z.enum(['UPI', 'BANK_TRANSFER', 'CASH']);

const monthParamRegex = /^\d{4}-(0[1-9]|1[0-2])$/;

const trainerFieldsObject = z.object({
  name: z.string().trim().min(2, 'Trainer name is required').max(120),
  phone: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(30).optional()),
  email: z
    .preprocess(
      (v) => (typeof v === 'string' && !v.trim() ? undefined : v),
      z.string().trim().email('Valid email address is required').optional()
    ),
  userId: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(120).optional()),
  specializations: z
    .array(z.string().trim().min(1).max(60))
    .max(12)
    .default([]),
  certification: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(120).optional()),
  baseSalaryInPaise: z.coerce.number().int().min(0, 'Base salary cannot be negative').max(500_000_000).default(0),
  commissionModel: trainerCommissionModelEnum,
  commissionRate: z.coerce.number().int().min(0, 'Commission rate cannot be negative').max(50_000_000).default(0),
  sessionRateInPaise: z.coerce.number().int().min(0).max(50_000_000).default(0),
  status: trainerStatusEnum.default('ACTIVE'),
  joinedAt: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'joinedAt must be a valid date',
    }),
});

export const createTrainerBodySchema = trainerFieldsObject.refine(
  (data) => {
    if (data.commissionModel === 'PERCENTAGE_OF_PT' || data.commissionModel === 'HYBRID') {
      return data.commissionRate >= 0 && data.commissionRate <= 100;
    }
    return true;
  },
  {
    message: 'Percentage commissionRate must be between 0 and 100',
    path: ['commissionRate'],
  }
);

export const updateTrainerBodySchema = trainerFieldsObject.partial().refine(
  (data) => {
    if (
      (data.commissionModel === 'PERCENTAGE_OF_PT' || data.commissionModel === 'HYBRID') &&
      data.commissionRate !== undefined
    ) {
      return data.commissionRate >= 0 && data.commissionRate <= 100;
    }
    return true;
  },
  {
    message: 'Percentage commissionRate must be between 0 and 100',
    path: ['commissionRate'],
  }
);

export const updateTrainerStatusBodySchema = z.object({
  status: trainerStatusEnum,
});

export const assignPtMemberBodySchema = z.object({
  memberId: z.string().trim().min(1, 'Member is required'),
  packageTitle: z.string().trim().min(2, 'PT package title is required').max(120),
  totalSessions: z.coerce.number().int().min(1, 'Total sessions must be >= 1').max(500),
  packageFeeInPaise: z.coerce.number().int().min(0, 'Package fee cannot be negative').max(500_000_000),
  startDate: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'startDate must be a valid date',
    }),
  expiryDate: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: 'expiryDate must be a valid date',
    }),
  paymentId: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional()),
});

export const logPtSessionBodySchema = z.object({
  assignmentId: z.string().trim().min(1, 'PT assignment ID is required'),
  sessionDate: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'sessionDate must be a valid date',
    }),
  durationMinutes: z.coerce.number().int().min(10).max(300).default(60),
  status: ptSessionStatusEnum.default('COMPLETED'),
  countNoShowAsUsed: z.boolean().default(false),
  notes: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(500).optional()),
});

export const trainerCommissionQuerySchema = z.object({
  month: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || monthParamRegex.test(val), {
      message: 'month must use YYYY-MM format',
    }),
});

export const markTrainerPayoutPaidBodySchema = z.object({
  month: z.string().trim().regex(monthParamRegex, 'month must use YYYY-MM format'),
  paymentMethod: payoutMethodEnum,
  notes: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(400).optional()),
});

// --- Supplement & Merchandise Store / POS & Net Profit Reports ---
export const PRODUCT_CATEGORIES = ['Supplement', 'Apparel', 'Accessory', 'Beverage'] as const;
export const POS_PAYMENT_METHODS = ['UPI', 'CASH', 'CARD'] as const;

export const productCategoryEnum = z.enum(PRODUCT_CATEGORIES);
export const posPaymentMethodEnum = z.enum(POS_PAYMENT_METHODS);

export const productListQuerySchema = z.object({
  category: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.enum(['Supplement', 'Apparel', 'Accessory', 'Beverage', 'ALL']).optional()),
  search: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(100).optional()),
  activeOnly: booleanInputSchema.optional(),
  lowStockOnly: booleanInputSchema.optional(),
});

export const createProductBodySchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(140),
  category: productCategoryEnum,
  sku: z.string().trim().min(2, 'SKU must be at least 2 characters').max(64),
  costPriceInPaise: z.coerce.number().int().min(0, 'Cost price cannot be negative').max(500_000_000),
  sellingPriceInPaise: z.coerce.number().int().min(0, 'Selling price cannot be negative').max(500_000_000),
  stockQty: z.coerce.number().int().min(0, 'Stock quantity cannot be negative').max(1_000_000).default(0),
  lowStockThreshold: z.coerce.number().int().min(0, 'Low stock threshold cannot be negative').max(10_000).default(5),
  isActive: booleanInputSchema.default(true),
});

export const updateProductBodySchema = createProductBodySchema.partial();

export const restockProductBodySchema = z.object({
  qty: z.coerce.number().int().min(1, 'Restock quantity must be at least 1').max(100_000),
});

export const createPosSaleBodySchema = z.object({
  memberId: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional()),
  customerName: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(120).optional()),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1, 'Product ID is required'),
        qty: z.coerce.number().int().min(1, 'Item quantity must be at least 1').max(10_000),
      })
    )
    .min(1, 'Cart must contain at least one product')
    .max(100),
  discountInPaise: z.coerce.number().int().min(0, 'Discount cannot be negative').max(500_000_000).default(0),
  paymentMethod: posPaymentMethodEnum.default('UPI'),
});

export const posSalesListQuerySchema = z.object({
  month: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || monthParamRegex.test(val), {
      message: 'month must use YYYY-MM format',
    }),
  paymentMethod: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.enum(['UPI', 'CASH', 'CARD', 'ALL']).optional()),
  search: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().max(100).optional()),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const profitLossQuerySchema = z.object({
  month: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || monthParamRegex.test(val), {
      message: 'month must use YYYY-MM format',
    }),
});

// --- Persistent Live Workout Sessions & Personal Records ---
export const workoutSetTypeEnum = z.enum([
  'WARMUP',
  'WORKING',
  'DROP',
  'REST_PAUSE',
  'FAILURE',
  'TIMED',
  'CARDIO',
]);

export const workoutWeightUnitEnum = z.enum(['kg', 'lb']);
export const workoutEffortModeEnum = z.enum(['RIR', 'RPE']);
export const workoutSessionStatusEnum = z.enum(['IN_PROGRESS', 'COMPLETED', 'DISCARDED']);

export const workoutSetInputSchema = z.object({
  id: z.string().trim().max(80).optional(),
  exerciseId: z
    .preprocess((v) => (v === '' || v === null ? undefined : v), z.string().trim().max(80).optional()),
  exerciseKey: z
    .preprocess((v) => (v === '' || v === null ? undefined : v), z.string().trim().max(120).optional()),
  exerciseName: z.string().trim().min(1, 'Exercise name is required').max(140),
  muscleGroup: z
    .preprocess((v) => (v === '' || v === null ? undefined : v), z.string().trim().max(60).optional()),
  supersetGroup: z
    .preprocess((v) => (v === '' || v === null ? undefined : v), z.string().trim().max(12).optional()),
  orderIndex: z.coerce.number().int().min(0).max(500).default(0),
  setNumber: z.coerce.number().int().min(1).max(100),
  setType: workoutSetTypeEnum.default('WORKING'),
  weightKg: optionalFiniteMetric(0, 1000, 'Weight'),
  unit: workoutWeightUnitEnum.default('kg'),
  reps: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.number().int().min(0).max(5000).optional()
  ),
  repsPerSide: booleanInputSchema.default(false),
  durationSeconds: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.number().int().min(0).max(86_400).optional()
  ),
  distanceMeters: optionalFiniteMetric(0, 500_000, 'Distance'),
  speedKph: optionalFiniteMetric(0, 80, 'Speed'),
  inclinePct: optionalFiniteMetric(-10, 45, 'Incline'),
  rpe: optionalFiniteMetric(5, 10, 'RPE'),
  rir: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.number().int().min(0).max(5).optional()
  ),
  completed: booleanInputSchema.default(false),
  completedAt: z
    .preprocess((v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'completedAt must be a valid date',
    }),
  notes: z.preprocess((v) => (v === null ? undefined : v), z.string().trim().max(300).optional()),
});

export const saveWorkoutSessionBodySchema = z.object({
  clientSessionId: z
    .preprocess((v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v), z.string().trim().max(100).optional()),
  sourceRoutineId: z
    .preprocess((v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v), z.string().trim().max(80).optional()),
  routineDayName: z
    .preprocess((v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v), z.string().trim().max(80).optional()),
  title: z.string().trim().min(1, 'Workout title is required').max(140),
  startedAt: z
    .preprocess((v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'startedAt must be a valid date',
    }),
  endedAt: z
    .preprocess((v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'endedAt must be a valid date',
    }),
  durationSeconds: z.coerce.number().int().min(0).max(86_400).default(0),
  notes: z.preprocess((v) => (v === null ? undefined : v), z.string().trim().max(1000).optional()),
  bodyWeightKg: optionalFiniteMetric(20, 350, 'Body weight'),
  effortMode: workoutEffortModeEnum.default('RIR'),
  isBackfill: booleanInputSchema.default(false),
  status: workoutSessionStatusEnum.default('COMPLETED'),
  sets: z.array(workoutSetInputSchema).max(400).default([]),
});

export const updateWorkoutSessionBodySchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  startedAt: z
    .preprocess((v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'startedAt must be a valid date',
    }),
  endedAt: z
    .preprocess((v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'endedAt must be a valid date',
    }),
  durationSeconds: z.coerce.number().int().min(0).max(86_400).optional(),
  notes: z.preprocess((v) => (v === null ? undefined : v), z.string().trim().max(1000).optional()),
  bodyWeightKg: optionalFiniteMetric(20, 350, 'Body weight'),
  effortMode: workoutEffortModeEnum.optional(),
  status: workoutSessionStatusEnum.optional(),
  sets: z.array(workoutSetInputSchema).max(400).optional(),
});

export const workoutSessionListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  from: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'from must be a valid date',
    }),
  to: z
    .preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'to must be a valid date',
    }),
  status: workoutSessionStatusEnum.optional(),
});

export const applyRoutineFromSessionBodySchema = z.object({
  dayName: z.string().trim().min(1).max(80),
  exercises: z
    .array(
      z.object({
        exerciseId: z.string().trim().min(1),
        sets: z.coerce.number().int().min(1).max(20),
        reps: z.string().trim().min(1).max(40),
        restSeconds: z.coerce.number().int().min(0).max(900).optional(),
        supersetGroup: z.string().trim().max(12).optional(),
        perSide: booleanInputSchema.optional(),
        notes: z.string().trim().max(300).optional(),
      })
    )
    .max(30),
});

// --- Member Portal Suite (Routines, Preferences, Journal & Self-Progress) ---
export const routineColorEnum = z.enum(['gold', 'emerald', 'sky', 'rose', 'violet', 'amber']);
export const weekdayEnum = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export const journalMoodEnum = z.enum(['STRONG', 'NORMAL', 'TIRED', 'SORE']);

export const memberRoutineExerciseSchema = z.object({
  exerciseId: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.string().trim().max(80).optional()),
  exerciseName: z.string().trim().min(1, 'Exercise name is required').max(140),
  muscleGroup: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.string().trim().max(60).optional()),
  equipment: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.string().trim().max(60).optional()),
  sets: z.coerce.number().int().min(1).max(20).default(3),
  reps: z.string().trim().min(1).max(40).default('10'),
  restSeconds: z.coerce.number().int().min(0).max(900).default(90),
  perSide: booleanInputSchema.optional(),
  supersetGroup: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.string().trim().max(12).optional()),
  notes: z.preprocess((v) => (v === null ? undefined : v), z.string().trim().max(300).optional()),
});

export const createMemberRoutineBodySchema = z.object({
  folder: z.string().trim().min(1).max(60).default('My Routines'),
  title: z.string().trim().min(1, 'Routine title is required').max(100),
  colorToken: routineColorEnum.default('gold'),
  note: z.preprocess((v) => (v === null ? undefined : v), z.string().trim().max(1000).optional()),
  assignedWeekdays: z.array(weekdayEnum).max(7).default([]),
  rotationOrder: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.coerce.number().int().min(0).max(100).optional()),
  exercises: z.array(memberRoutineExerciseSchema).min(1, 'Add at least one exercise').max(30),
});

export const updateMemberRoutineBodySchema = z.object({
  folder: z.string().trim().min(1).max(60).optional(),
  title: z.string().trim().min(1).max(100).optional(),
  colorToken: routineColorEnum.optional(),
  note: z.preprocess((v) => (v === null ? undefined : v), z.string().trim().max(1000).optional()),
  assignedWeekdays: z.array(weekdayEnum).max(7).optional(),
  rotationOrder: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.coerce.number().int().min(0).max(100).optional()),
  isArchived: booleanInputSchema.optional(),
  exercises: z.array(memberRoutineExerciseSchema).min(1).max(30).optional(),
});

export const updateMemberPreferencesBodySchema = z.object({
  planMode: z.enum(['WEEKLY', 'ROTATION']).optional(),
  weeklyGoalDays: z.coerce.number().int().min(1).max(7).optional(),
  restDefaultSeconds: z.coerce.number().int().min(15).max(900).optional(),
  preferredUnit: workoutWeightUnitEnum.optional(),
  effortMode: workoutEffortModeEnum.optional(),
  goalWeightKg: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : v),
    z.coerce.number().finite().min(20).max(350).nullable().optional()
  ),
});

export const createJournalNoteBodySchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(140),
  body: z.string().trim().min(1, 'Note content is required').max(4000),
  mood: z.preprocess((v) => (v === null || v === '' ? undefined : v), journalMoodEnum.optional()),
  entryDate: z
    .preprocess((v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'entryDate must be a valid date',
    }),
});

export const updateJournalNoteBodySchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  body: z.string().trim().min(1).max(4000).optional(),
  mood: z.preprocess((v) => (v === null || v === '' ? undefined : v), journalMoodEnum.optional()),
  entryDate: z
    .preprocess((v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v), z.string().trim().optional())
    .refine((val) => !val || !Number.isNaN(Date.parse(val)), {
      message: 'entryDate must be a valid date',
    }),
});
