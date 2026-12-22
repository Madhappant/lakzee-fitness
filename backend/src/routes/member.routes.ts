import { Router } from 'express';
import { createMember, getMembers, getMemberById, deleteMember, updateMember } from '../controllers/member.controller';
import { getMemberWorkouts, putMemberWorkouts } from '../controllers/exercise.controller';
import { getMemberWorkoutPrs, getMemberWorkoutSessions } from '../controllers/workout-session.controller';
import {
  downloadMemberDietPdf,
  getMemberDiet,
  putMemberDiet,
} from '../controllers/diet.controller';
import {
  deleteMemberProgress,
  getMemberProgress,
  logMemberProgress,
} from '../controllers/progress.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { upload } from '../middlewares/upload.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import {
  createMemberBodySchema,
  logBodyProgressBodySchema,
  memberSortQuerySchema,
  putMemberDietBodySchema,
  putMemberWorkoutBodySchema,
  updateMemberBodySchema,
  workoutSessionListQuerySchema,
} from '../validators/domain.schemas';

const router = Router();

router.use(requireAuth);

router.post('/', requireRole(['ADMIN', 'RECEPTIONIST', 'STAFF']), upload.single('photo'), validateRequest({ body: createMemberBodySchema }), createMember);
router.get('/', requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF']), validateRequest({ query: memberSortQuerySchema }), getMembers);
router.get('/:id/diet/pdf', requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF', 'MEMBER']), downloadMemberDietPdf);
router.get('/:id/diet', requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF', 'MEMBER']), getMemberDiet);
router.put('/:id/diet', requireRole(['ADMIN', 'TRAINER', 'STAFF']), validateRequest({ body: putMemberDietBodySchema }), putMemberDiet);
router.get('/:id/progress', requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF', 'MEMBER']), getMemberProgress);
router.post('/:id/progress', requireRole(['ADMIN', 'TRAINER', 'STAFF']), validateRequest({ body: logBodyProgressBodySchema }), logMemberProgress);
router.delete('/:id/progress/:entryId', requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN']), deleteMemberProgress);
router.get('/:id/workouts', requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF', 'MEMBER']), getMemberWorkouts);
router.put('/:id/workouts', requireRole(['ADMIN', 'TRAINER', 'STAFF']), validateRequest({ body: putMemberWorkoutBodySchema }), putMemberWorkouts);
router.get('/:id/workout-sessions', requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF', 'MEMBER']), validateRequest({ query: workoutSessionListQuerySchema }), getMemberWorkoutSessions);
router.get('/:id/workout-prs', requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF', 'MEMBER']), getMemberWorkoutPrs);
router.get('/:id', requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF', 'MEMBER']), getMemberById);
router.put('/:id', requireRole(['ADMIN', 'RECEPTIONIST', 'STAFF']), upload.single('photo'), validateRequest({ body: updateMemberBodySchema }), updateMember);
router.delete('/:id', requireRole(['SUPER_ADMIN', 'ADMIN']), deleteMember);

export default router;
