/* eslint-disable @typescript-eslint/no-explicit-any */

export interface ApiResponseMeta {
  total?: number;
  count?: number;
  sort?: string;
  cached?: boolean;
  branchId?: string;
  limit?: number;
  nextCursor?: string | null;
  hasMore?: boolean;
  [key: string]: unknown;
}

export interface ApiResponse<T = any, M extends ApiResponseMeta = ApiResponseMeta> {
  success?: boolean;
  status: "success" | "error";
  data: T;
  message?: string;
  meta?: M;
}

export type UserRole =
  | "SUPER_ADMIN"
  | "BRANCH_ADMIN"
  | "ADMIN"
  | "RECEPTIONIST"
  | "TRAINER"
  | "STAFF"
  | "MEMBER";

export interface BranchRecord {
  id: string;
  name: string;
  code: string;
  location: string;
  status: "ACTIVE" | "INACTIVE" | string;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserSummary {
  id: string;
  email: string;
  role: UserRole;
  branchId?: string | null;
  firstName: string;
  lastName: string;
  phone?: string | null;
  createdAt?: string;
  updatedAt?: string;
  roleAssignedAt?: string | null;
}

export interface PlanRecord {
  id: string;
  branchId?: string | null;
  name: string;
  description?: string | null;
  price: number;
  durationDays: number;
  gstPercentage: number;
  isActive: boolean;
}

export interface MemberSubscriptionSummary {
  status: string;
  startDate?: string;
  endDate?: string;
  plan?: { id: string; name: string; price: number };
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  subtotal?: number;
  taxRate?: number;
  taxAmount?: number;
  totalAmount?: number;
  status?: string;
  issuedAt?: string;
}

export interface LegacyDietPlanRecord {
  id: string;
  title?: string | null;
  notes?: string | null;
  mealsData?: unknown;
}

export interface LegacyWorkoutRoutineRecord {
  id: string;
  title?: string | null;
  notes?: string | null;
  exercisesData?: unknown;
}

export interface MemberRecord extends UserSummary {
  memberProfile?: {
    id: string;
    branchId?: string | null;
    memberId: string;
    whatsappNumber?: string | null;
    notificationsEnabled?: boolean;
    photoUrl?: string | null;
    gender?: "MALE" | "FEMALE" | "OTHER" | null;
    height?: number | null;
    heightCm?: number | null;
    bloodGroup?: string | null;
    address?: string | null;
    emergencyContact?: string | null;
    dob?: string | null;
    joiningDate?: string;
    qrCode?: string;
    subscriptions?: MemberSubscriptionSummary[];
    dietPlans?: LegacyDietPlanRecord[];
    workoutRoutines?: LegacyWorkoutRoutineRecord[];
  } | null;
}

export interface SubscriptionRecord {
  id: string;
  branchId?: string | null;
  memberId: string;
  planId: string;
  startDate: string;
  endDate: string;
  status: "ACTIVE" | "EXPIRED" | "FROZEN" | "CANCELLED";
  paymentStatus: "PAID" | "PENDING";
  paymentMethod: string;
  balanceAmount: number;
  createdAt: string;
  plan?: PlanRecord;
  member?: {
    id: string;
    branchId?: string | null;
    memberId: string;
    photoUrl?: string;
    user?: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
      phone?: string;
    };
  };
}

export interface PaymentStats {
  todaysCollection: number;
  thisMonth: number;
  totalRecords: number;
  totalPending: number;
}

export interface AttendanceRecord {
  id: string;
  branchId?: string | null;
  memberId: string;
  checkIn: string;
  checkOut: string | null;
  date: string;
  member?: {
    id: string;
    branchId?: string | null;
    memberId: string;
    user?: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
      phone?: string | null;
    };
  };
}

export interface ExpenseRecord {
  id: string;
  branchId?: string | null;
  title: string;
  category: string;
  amount: number;
  amountInPaise?: number | null;
  date: string;
  paymentMethod: string;
  isRecurring?: boolean;
  recordedBy?: string | null;
  notes?: string;
}

export interface SettingsRecord {
  id: string;
  branchId?: string | null;
  gymName: string;
  logoUrl?: string | null;
  branch?: string | null;
  workingHours?: string | null;
  gstNumber?: string | null;
  address?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  whatsappRemindersEnabled?: boolean;
  emailRemindersEnabled?: boolean;
  reminderMilestones?: string;
  upiId?: string | null;
  upiPayeeName?: string | null;
  upiQrImageUrl?: string | null;
  secondaryUpiId?: string | null;
  secondaryUpiPayeeName?: string | null;
  secondaryUpiQrImageUrl?: string | null;
  onlinePaymentMode?: OnlinePaymentMode | null;
  supportWhatsapp?: string | null;
}

export interface NotificationChannelStatus {
  whatsappAutoConfigured: boolean;
  emailAutoConfigured: boolean;
  whatsappProvider: string;
  emailProvider: string;
}

export interface NotificationLogRecord {
  id: string;
  branchId?: string | null;
  memberId: string;
  channel: "WHATSAPP" | "EMAIL" | string;
  milestone: "7_DAYS" | "3_DAYS" | "1_DAY" | "EXPIRED" | string;
  cycleExpiryDate: string;
  status: "SENT" | "FAILED" | "SKIPPED" | string;
  providerMessageId?: string | null;
  errorMessage?: string | null;
  sentAt: string;
  branch?: { id: string; name: string; code: string } | null;
  member?: {
    id: string;
    memberId: string;
    whatsappNumber?: string | null;
    notificationsEnabled?: boolean;
    user?: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
      phone?: string | null;
    } | null;
  } | null;
}

export interface ReminderBatchSummary {
  dryRun: boolean;
  timeZone: string;
  targetDate: string;
  evaluatedMembers: number;
  matchedMilestones: number;
  sent: number;
  failed: number;
  skippedDuplicate: number;
  skippedOptOut: number;
  skippedChannelDisabled: number;
}

export interface AnnouncementRecord {
  id: string;
  branchId?: string | null;
  title: string;
  message: string;
  authorId: string;
  createdAt: string;
  author?: { firstName: string; lastName: string };
}

export interface NotificationItem {
  id: string;
  type: "EXPIRY" | "PAYMENT" | "SYSTEM" | "ANNOUNCEMENT";
  title: string;
  message: string;
  date: string;
  link: string;
  read: boolean;
}

export interface ConsultationInquiryInput {
  name: string;
  phone: string;
  email?: string;
  goal: string;
  message?: string;
}

export type OnlinePaymentMode = "UPI_DIRECT" | "RAZORPAY" | "BOTH";
export type UpiAccountSlot = "PRIMARY" | "SECONDARY";

export interface UpiAccountConfig {
  slot: UpiAccountSlot;
  label: string;
  upiId: string;
  payeeName: string;
  qrImageUrl?: string | null;
  upiUri?: string;
}

export interface RazorpayGatewayStatus {
  configured: boolean;
  mockMode: boolean;
  testMode: boolean;
  keyIdPrefix: string | null;
}

export interface BranchPaymentConfig {
  mode: OnlinePaymentMode;
  upiConfigured: boolean;
  primary: UpiAccountConfig | null;
  secondary: UpiAccountConfig | null;
  supportWhatsapp?: string | null;
  razorpay?: RazorpayGatewayStatus;
}

export interface PaymentTransactionRecord {
  id: string;
  branchId?: string | null;
  invoiceId?: string | null;
  memberId?: string | null;
  planId?: string | null;
  amount: number;
  amountInPaise?: number | null;
  currency: string;
  method: string;
  transactionId?: string | null;
  utrNumber?: string | null;
  upiAccountUsed?: UpiAccountSlot | string | null;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  invoiceNumber?: string | null;
  receiptUrl?: string | null;
  previousExpiryDate?: string | null;
  newExpiryDate?: string | null;
  status: "CREATED" | "PENDING_VERIFICATION" | "CAPTURED" | "FAILED" | "REFUNDED" | "COMPLETED" | string;
  paymentDate: string;
  submittedAt?: string | null;
  paidAt?: string | null;
  verifiedAt?: string | null;
  rejectionReason?: string | null;
  failureReason?: string | null;
  notes?: string | null;
  branch?: { id: string; name: string; code: string } | null;
  plan?: { id: string; name: string; durationDays: number; price: number } | null;
  member?: {
    id: string;
    memberId: string;
    user?: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
      phone?: string | null;
    } | null;
  } | null;
}

export interface UpiIntentResponse {
  mode: OnlinePaymentMode;
  accountSlot: UpiAccountSlot;
  activeAccount: UpiAccountConfig & { upiUri: string };
  primary: (UpiAccountConfig & { upiUri: string }) | null;
  secondary: (UpiAccountConfig & { upiUri: string }) | null;
  amountInPaise: number;
  amount: number;
  currency: string;
  plan: {
    id: string;
    name: string;
    durationDays: number;
    price: number;
    priceInPaise: number;
  };
  member: {
    id: string;
    memberId: string;
    name: string;
    branchId: string;
  };
}

export interface CreatePaymentOrderResponse {
  paymentRecordId: string;
  orderId: string;
  amountInPaise: number;
  amount: number;
  currency: string;
  keyId: string;
  mockMode: boolean;
  member: {
    id: string;
    memberId: string;
    name: string;
    email?: string | null;
    phone?: string | null;
    branchId: string;
    branchName: string;
  };
  plan: {
    id: string;
    name: string;
    durationDays: number;
    price: number;
    priceInPaise: number;
  };
}

export interface PublicRenewalContext {
  member: {
    id: string;
    memberId: string;
    name: string;
    branchId: string;
    branchName: string;
  };
  currentSubscription: {
    planId: string;
    planName: string;
    endDate: string;
    isActive: boolean;
  } | null;
  selectedPlanId: string | null;
  paymentConfig?: BranchPaymentConfig;
  plans: Array<{
    id: string;
    name: string;
    description?: string | null;
    price: number;
    priceInPaise: number;
    durationDays: number;
    gstPercentage: number;
  }>;
}

export interface RenewalLinkResponse {
  memberId: string;
  memberCode: string;
  branchId: string;
  token: string;
  renewalUrl: string;
  expiresInHours: number;
}

export type ExerciseMuscleGroup =
  | "Chest"
  | "Back"
  | "Legs"
  | "Shoulders"
  | "Biceps"
  | "Triceps"
  | "Core"
  | "Full Body";

export type ExerciseEquipment =
  | "Barbell"
  | "Dumbbell"
  | "Cable"
  | "Machine"
  | "Bodyweight"
  | "Kettlebell";

export type ExerciseEra =
  | "Classic Foundational"
  | "Golden Era"
  | "Modern Biomechanical"
  | "Modern Functional";

export type ExerciseDifficulty = "Beginner" | "Intermediate" | "Advanced";

export interface ExerciseRecord {
  id: string;
  name: string;
  muscleGroup: ExerciseMuscleGroup;
  equipment: ExerciseEquipment;
  era: ExerciseEra;
  difficulty: ExerciseDifficulty;
  defaultSets: number;
  defaultReps: string;
  formCue: string;
  isGlobal: boolean;
  branchId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AssignedWorkoutExerciseItem {
  exerciseId: string;
  sets: number;
  reps: string;
  restSeconds?: number | null;
  supersetGroup?: string | null;
  supersetRestSeconds?: number | null;
  backupExerciseId?: string | null;
  targetRpe?: number | null;
  targetRir?: number | null;
  perSide?: boolean;
  notes?: string;
  exercise?: ExerciseRecord | null;
  backupExercise?: {
    id: string;
    name: string;
    muscleGroup?: string;
    equipment?: string;
  } | null;
}

export interface AssignedWorkoutDay {
  dayName: string;
  dayNote?: string;
  exercises: AssignedWorkoutExerciseItem[];
}

export interface MemberWorkoutRecord {
  id: string;
  branchId?: string | null;
  memberId: string;
  planTitle: string;
  routineNote?: string | null;
  assignedDays: AssignedWorkoutDay[];
  updatedBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type WorkoutSetType =
  | "WARMUP"
  | "WORKING"
  | "DROP"
  | "REST_PAUSE"
  | "FAILURE"
  | "TIMED"
  | "CARDIO";

export type WorkoutWeightUnit = "kg" | "lb";
export type WorkoutEffortMode = "RIR" | "RPE";
export type WorkoutSessionStatus = "IN_PROGRESS" | "COMPLETED" | "DISCARDED";
export type WorkoutRecordType =
  | "BEST_WEIGHT"
  | "BEST_1RM"
  | "BEST_VOLUME"
  | "BEST_REPS"
  | "BEST_TIME";

export interface WorkoutSetLogRecord {
  id?: string;
  sessionId?: string;
  exerciseId?: string | null;
  exerciseKey: string;
  exerciseName: string;
  muscleGroup?: string | null;
  supersetGroup?: string | null;
  orderIndex: number;
  setNumber: number;
  setType: WorkoutSetType;
  weightKg?: number | null;
  unit: WorkoutWeightUnit;
  reps?: number | null;
  repsPerSide?: boolean;
  durationSeconds?: number | null;
  distanceMeters?: number | null;
  speedKph?: number | null;
  inclinePct?: number | null;
  rpe?: number | null;
  rir?: number | null;
  completed: boolean;
  completedAt?: string | null;
  isPr?: boolean;
  notes?: string | null;
}

export interface WorkoutSessionRecord {
  id: string;
  clientSessionId?: string | null;
  branchId?: string | null;
  memberId: string;
  sourceRoutineId?: string | null;
  routineDayName?: string | null;
  title: string;
  startedAt: string;
  endedAt?: string | null;
  durationSeconds: number;
  totalVolumeKg: number;
  totalSets: number;
  completedSets: number;
  notes?: string | null;
  bodyWeightKg?: number | null;
  effortMode: WorkoutEffortMode;
  isBackfill: boolean;
  status: WorkoutSessionStatus;
  createdAt: string;
  updatedAt: string;
  sets: WorkoutSetLogRecord[];
}

export interface ExercisePersonalRecord {
  id?: string;
  exerciseId?: string | null;
  exerciseKey: string;
  exerciseName: string;
  recordType: WorkoutRecordType;
  value: number;
  weightKg?: number | null;
  reps?: number | null;
  sessionId: string;
  achievedAt: string;
}

export interface ExerciseHistoryResponse {
  exerciseKey: string;
  lastSessionDate: string | null;
  lastSets: WorkoutSetLogRecord[];
  sessions: Array<{
    id: string;
    title: string;
    startedAt: string;
    sets: WorkoutSetLogRecord[];
  }>;
  trend: Array<{
    sessionId: string;
    date: string;
    best1RM: number;
    topWeight: number;
    volume: number;
  }>;
}

export interface SaveWorkoutSessionPayload {
  clientSessionId?: string;
  sourceRoutineId?: string | null;
  routineDayName?: string | null;
  title: string;
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
  notes?: string;
  bodyWeightKg?: number | null;
  effortMode?: WorkoutEffortMode;
  isBackfill?: boolean;
  status?: WorkoutSessionStatus;
  sets: Omit<WorkoutSetLogRecord, "id" | "sessionId" | "isPr">[];
}

export interface UpdateWorkoutSessionPayload {
  title?: string;
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
  notes?: string;
  bodyWeightKg?: number | null;
  effortMode?: WorkoutEffortMode;
  status?: WorkoutSessionStatus;
  sets?: Omit<WorkoutSetLogRecord, "id" | "sessionId" | "isPr">[];
}

export interface BodyProgressEntry {
  id: string;
  branchId?: string | null;
  memberId: string;
  recordedAt: string;
  weightKg: number;
  bodyFatPercent?: number | null;
  chestCm?: number | null;
  armCm?: number | null;
  waistCm?: number | null;
  bmi?: number | null;
  notes?: string | null;
  recordedBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BodyMetricDeltas {
  weightChange: number | null;
  bodyFatChange: number | null;
  chestChange: number | null;
  armChange: number | null;
  waistChange: number | null;
  bmiChange: number | null;
}

export interface BodyProgressSummary extends BodyMetricDeltas {
  totalEntries: number;
  heightCm: number | null;
  latestRecordedAt: string | null;
  weightKg: number | null;
  bodyFatPercent: number | null;
  chestCm: number | null;
  armCm: number | null;
  waistCm: number | null;
  bmi: number | null;
  vsPrevious: BodyMetricDeltas;
}

export interface MemberProgressResponse {
  memberId: string;
  userId: string;
  branchId: string;
  entries: BodyProgressEntry[];
  summary: BodyProgressSummary;
}

export interface LogBodyProgressPayload {
  recordedAt?: string;
  weightKg: number;
  bodyFatPercent?: number;
  chestCm?: number;
  armCm?: number;
  waistCm?: number;
  heightCm?: number;
  notes?: string;
}

export type FoodCategory =
  | "Protein"
  | "Carbs"
  | "Healthy Fats"
  | "Vegetables"
  | "Supplements"
  | "Beverages";

export type FoodDietType = "Veg" | "Eggetarian" | "Non-Veg" | "Vegan";

export type DietGoal = "Bulking" | "Cutting" | "Maintenance" | "Body Recomp";

export interface FoodItemRecord {
  id: string;
  name: string;
  category: FoodCategory;
  servingSize: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  dietType: FoodDietType;
  isGlobal: boolean;
  branchId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface DietMealItemRecord {
  foodId: string;
  foodName: string;
  servingSize: string;
  category?: string;
  dietType?: string;
  servings: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
}

export interface MacroTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
}

export interface DietMealSlotRecord {
  slotName: string;
  time: string;
  items: DietMealItemRecord[];
  notes?: string;
  mealTotals?: MacroTotals;
}

export interface DietTargetComparison {
  calorieDiff: number;
  proteinDiff: number;
  carbsDiff: number;
  fatsDiff: number;
  caloriePct: number;
  proteinPct: number;
  carbsPct: number;
  fatsPct: number;
}

export interface MemberDietPlanRecord {
  id: string;
  branchId?: string | null;
  memberId: string;
  planTitle: string;
  goal: DietGoal;
  dietPreference: FoodDietType;
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatsG: number;
  waterTargetLiters: number;
  meals: DietMealSlotRecord[];
  totals: MacroTotals;
  targetComparison: DietTargetComparison;
  supplementsNote?: string | null;
  updatedBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemberDietResponse {
  member: {
    id: string;
    userId: string;
    branchId: string;
    memberCode: string;
    name: string;
    phone?: string | null;
    whatsappNumber?: string | null;
    gymName: string;
    branchName: string;
    branchLocation?: string | null;
  };
  plan: MemberDietPlanRecord | null;
}

export interface CreateCustomFoodPayload {
  name: string;
  category: FoodCategory;
  servingSize: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  dietType: FoodDietType;
}

export interface SaveMemberDietPayload {
  planTitle: string;
  goal: DietGoal;
  dietPreference: FoodDietType;
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatsG: number;
  waterTargetLiters: number;
  meals: Array<{
    slotName: string;
    time: string;
    items: Array<{
      foodId: string;
      servings: number;
    }>;
    notes?: string;
  }>;
  supplementsNote?: string;
}

export type TrainerCommissionModel = "PERCENTAGE_OF_PT" | "FLAT_PER_SESSION" | "HYBRID";
export type TrainerStatus = "ACTIVE" | "INACTIVE";
export type PTSessionStatus = "COMPLETED" | "NO_SHOW" | "CANCELLED";
export type PayoutMethod = "UPI" | "BANK_TRANSFER" | "CASH";

export interface TrainerRecord {
  id: string;
  branchId?: string | null;
  userId?: string | null;
  name: string;
  phone?: string | null;
  email?: string | null;
  specializations: string[];
  certification?: string | null;
  baseSalaryInPaise: number;
  commissionModel: TrainerCommissionModel;
  commissionRate: number;
  sessionRateInPaise: number;
  status: TrainerStatus;
  joinedAt: string;
  createdAt: string;
  updatedAt: string;
  activeClientsCount?: number;
  activeAssignmentsCount?: number;
  sessionsThisMonth?: number;
}

export interface TrainerListResponse {
  trainers: TrainerRecord[];
  summary: {
    month: string;
    totalTrainers: number;
    activeTrainers: number;
    activePtMembers: number;
    sessionsCompletedThisMonth: number;
  };
}

export interface TrainerAssignedMemberRecord {
  id: string;
  branchId?: string | null;
  memberId: string;
  memberUserId?: string | null;
  memberCode: string;
  memberName: string;
  memberPhone?: string | null;
  trainerId: string;
  packageTitle: string;
  totalSessions: number;
  completedSessions: number;
  remainingSessions: number;
  isLowSessions: boolean;
  packageFeeInPaise: number;
  startDate: string;
  expiryDate: string;
  status: "ACTIVE" | "COMPLETED" | "EXPIRED";
  createdAt: string;
}

export interface TrainerSessionLogRecord {
  id: string;
  assignmentId: string;
  trainerId: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  packageTitle: string;
  sessionDate: string;
  durationMinutes: number;
  status: PTSessionStatus;
  notes?: string | null;
  loggedBy?: string | null;
  createdAt: string;
}

export interface TrainerCommissionEntry {
  trainerId: string;
  trainerName: string;
  trainerStatus: TrainerStatus;
  branchId: string;
  month: string;
  commissionModel: TrainerCommissionModel;
  commissionRate: number;
  sessionRateInPaise: number;
  ptPackagesCount: number;
  ptRevenueInPaise: number;
  sessionsCompleted: number;
  baseSalaryInPaise: number;
  commissionEarnedInPaise: number;
  totalPayableInPaise: number;
  status: "PENDING" | "PAID";
  payoutId?: string | null;
  paidAt?: string | null;
  paymentMethod?: PayoutMethod | null;
  notes?: string | null;
}

export interface TrainerCommissionsResponse {
  month: string;
  entries: TrainerCommissionEntry[];
  summary: {
    month: string;
    totalPayableInPaise: number;
    totalCommissionInPaise: number;
    pendingPayableInPaise: number;
    pendingCommissionInPaise: number;
    paidPayableInPaise: number;
    pendingCount: number;
    paidCount: number;
    sessionsCompleted: number;
  };
}

export interface SaveTrainerPayload {
  name: string;
  phone?: string;
  email?: string;
  specializations: string[];
  certification?: string;
  baseSalaryInPaise: number;
  commissionModel: TrainerCommissionModel;
  commissionRate: number;
  sessionRateInPaise?: number;
  status?: TrainerStatus;
}

export interface AssignPtMemberPayload {
  memberId: string;
  packageTitle: string;
  totalSessions: number;
  packageFeeInPaise: number;
  startDate?: string;
  expiryDate: string;
}

export interface LogPtSessionPayload {
  assignmentId: string;
  sessionDate?: string;
  durationMinutes?: number;
  status?: PTSessionStatus;
  countNoShowAsUsed?: boolean;
  notes?: string;
}

export interface MarkTrainerPayoutPaidPayload {
  month: string;
  paymentMethod: PayoutMethod;
  notes?: string;
}

export type ProductCategory = "Supplement" | "Apparel" | "Accessory" | "Beverage";
export type PosPaymentMethod = "UPI" | "CASH" | "CARD";

export interface ProductRecord {
  id: string;
  branchId?: string | null;
  name: string;
  category: ProductCategory;
  sku: string;
  costPriceInPaise: number;
  sellingPriceInPaise: number;
  stockQty: number;
  lowStockThreshold: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductsListResponse {
  products: ProductRecord[];
  summary: {
    totalProducts: number;
    lowStockCount: number;
    outOfStockCount: number;
    inventoryValueInPaise: number;
  };
}

export interface CreateProductPayload {
  name: string;
  category: ProductCategory;
  sku: string;
  costPriceInPaise: number;
  sellingPriceInPaise: number;
  stockQty: number;
  lowStockThreshold?: number;
  isActive?: boolean;
}

export type UpdateProductPayload = Partial<CreateProductPayload>;

export interface POSSaleLineItem {
  productId: string;
  productName: string;
  sku: string;
  qty: number;
  unitCostInPaise: number;
  unitPriceInPaise: number;
  lineTotalInPaise: number;
}

export interface POSSaleRecord {
  id: string;
  branchId?: string | null;
  invoiceNumber: string;
  memberId?: string | null;
  customerName?: string | null;
  items: POSSaleLineItem[];
  subtotalInPaise: number;
  discountInPaise: number;
  totalInPaise: number;
  totalCogsInPaise: number;
  paymentMethod: PosPaymentMethod;
  soldBy?: string | null;
  soldAt: string;
  createdAt: string;
  member?: {
    id: string;
    memberId: string;
    user?: {
      firstName?: string | null;
      lastName?: string | null;
      email?: string | null;
    } | null;
  } | null;
}

export interface POSSalesListResponse {
  sales: POSSaleRecord[];
  summary: {
    salesCount: number;
    revenueInPaise: number;
    cogsInPaise: number;
    grossProfitInPaise: number;
  };
  month: string | null;
}

export interface CreatePosSalePayload {
  memberId?: string;
  customerName?: string;
  items: Array<{ productId: string; qty: number }>;
  discountInPaise?: number;
  paymentMethod: PosPaymentMethod;
}

export interface ProfitLossMonthlyBucket {
  month: string;
  label: string;
  incoming: {
    membershipRevenueInPaise: number;
    ptRevenueInPaise: number;
    posSalesInPaise: number;
    totalIncomingInPaise: number;
  };
  outgoing: {
    operatingExpensesInPaise: number;
    trainerPayoutsInPaise: number;
    posCogsInPaise: number;
    totalOutgoingInPaise: number;
  };
  netProfitInPaise: number;
  profitMarginPercent: number;
}

export interface ProfitLossReport {
  month: string;
  previousMonth: string;
  incoming: ProfitLossMonthlyBucket["incoming"];
  outgoing: ProfitLossMonthlyBucket["outgoing"];
  netProfitInPaise: number;
  profitMarginPercent: number;
  comparison: {
    previousTotalIncomingInPaise: number;
    previousTotalOutgoingInPaise: number;
    previousNetProfitInPaise: number;
    netProfitDeltaInPaise: number;
    netProfitDeltaPercent: number | null;
  };
  expenseBreakdown: Array<{
    category: string;
    amountInPaise: number;
    percentOfTotal: number;
  }>;
  trend: ProfitLossMonthlyBucket[];
}
