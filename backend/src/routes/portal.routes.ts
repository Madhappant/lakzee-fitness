import { Router } from 'express';
import { getMyProfile, getMyAttendance, getMySubscriptions, uploadPhoto, getMyDietPlan, getMyWorkoutRoutine } from '../controllers/portal.controller';
import {
  applySessionChangesToRoutine,
  createMyWorkoutSession,
  deleteMyWorkoutSession,
  getMyExerciseHistory,
  getMyWorkoutPrs,
  getMyWorkoutSessionById,
  getMyWorkoutSessions,
  patchMyWorkoutSession,
} from '../controllers/workout-session.controller';
import {
  createMyBodyProgress,
  createMyJournalNote,
  createMyRoutine,
  deleteMyBodyProgress,
  deleteMyJournalNote,
  deleteMyRoutine,
  exportMyPortalData,
  getMyBodyProgress,
  getMyJournal,
  getMyPreferences,
  getMyRoutines,
  getMySummary,
  patchMyJournalNote,
  patchMyPreferences,
  patchMyRoutine,
} from '../controllers/member-portal.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { upload } from '../middlewares/upload.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import {
  applyRoutineFromSessionBodySchema,
  createJournalNoteBodySchema,
  createMemberRoutineBodySchema,
  logBodyProgressBodySchema,
  saveWorkoutSessionBodySchema,
  updateJournalNoteBodySchema,
  updateMemberPreferencesBodySchema,
  updateMemberRoutineBodySchema,
  updateWorkoutSessionBodySchema,
  workoutSessionListQuerySchema,
} from '../validators/domain.schemas';

const router = Router();

router.use(requireAuth);
router.use(requireRole(['MEMBER']));

router.get('/me', getMyProfile);
router.get('/attendance', getMyAttendance);
router.get('/subscriptions', getMySubscriptions);
router.post('/photo', upload.single('photo'), uploadPhoto);
router.get('/diet', getMyDietPlan);
router.get('/workout', getMyWorkoutRoutine);

// Wave 1: Persistent Live Workout Sessions, History, Backfill, Edit & PRs
router.get('/workout-sessions', validateRequest({ query: workoutSessionListQuerySchema }), getMyWorkoutSessions);
router.post('/workout-sessions', validateRequest({ body: saveWorkoutSessionBodySchema }), createMyWorkoutSession);
router.get('/workout-sessions/:id', getMyWorkoutSessionById);
router.patch('/workout-sessions/:id', validateRequest({ body: updateWorkoutSessionBodySchema }), patchMyWorkoutSession);
router.delete('/workout-sessions/:id', deleteMyWorkoutSession);
router.post(
  '/workout-sessions/:id/apply-to-routine',
  validateRequest({ body: applyRoutineFromSessionBodySchema }),
  applySessionChangesToRoutine
);
router.get('/workout-prs', getMyWorkoutPrs);
router.get('/exercises/:exerciseKey/history', getMyExerciseHistory);

// v1.2.0: Member Portal Suite (Summary, Routines, Preferences, Self-Progress, Journal & Export)
router.get('/summary', getMySummary);
router.get('/routines', getMyRoutines);
router.post('/routines', validateRequest({ body: createMemberRoutineBodySchema }), createMyRoutine);
router.patch('/routines/:id', validateRequest({ body: updateMemberRoutineBodySchema }), patchMyRoutine);
router.delete('/routines/:id', deleteMyRoutine);
router.get('/preferences', getMyPreferences);
router.patch('/preferences', validateRequest({ body: updateMemberPreferencesBodySchema }), patchMyPreferences);
router.get('/progress', getMyBodyProgress);
router.post('/progress', validateRequest({ body: logBodyProgressBodySchema }), createMyBodyProgress);
router.delete('/progress/:entryId', deleteMyBodyProgress);
router.get('/journal', getMyJournal);
router.post('/journal', validateRequest({ body: createJournalNoteBodySchema }), createMyJournalNote);
router.patch('/journal/:id', validateRequest({ body: updateJournalNoteBodySchema }), patchMyJournalNote);
router.delete('/journal/:id', deleteMyJournalNote);
router.get('/export', exportMyPortalData);

export default router;
