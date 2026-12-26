import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { asyncHandler } from '../middlewares/error.middleware';
import { memberPortalService } from '../services/member-portal.service';
import { sendSuccess } from '../utils/response';

export const getMySummary = asyncHandler(async (req: AuthRequest, res: Response) => {
  const summary = await memberPortalService.getMySummary(req.user?.id);
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, { data: summary });
});

export const getMyRoutines = asyncHandler(async (req: AuthRequest, res: Response) => {
  const includeArchived = req.query.includeArchived === 'true' || req.query.includeArchived === '1';
  const routines = await memberPortalService.listRoutines(req.user?.id, includeArchived);
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, { data: routines, meta: { total: routines.length } });
});

export const createMyRoutine = asyncHandler(async (req: AuthRequest, res: Response) => {
  const created = await memberPortalService.createRoutine(req.user?.id, req.body);
  return sendSuccess(res, { statusCode: 201, data: created });
});

export const patchMyRoutine = asyncHandler(async (req: AuthRequest, res: Response) => {
  const updated = await memberPortalService.updateRoutine(req.user?.id, String(req.params.id), req.body);
  return sendSuccess(res, { data: updated });
});

export const deleteMyRoutine = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await memberPortalService.deleteRoutine(req.user?.id, String(req.params.id));
  return sendSuccess(res, { data: result });
});

export const getMyPreferences = asyncHandler(async (req: AuthRequest, res: Response) => {
  const prefs = await memberPortalService.getPreferences(req.user?.id);
  return sendSuccess(res, { data: prefs });
});

export const patchMyPreferences = asyncHandler(async (req: AuthRequest, res: Response) => {
  const prefs = await memberPortalService.updatePreferences(req.user?.id, req.body);
  return sendSuccess(res, { data: prefs });
});

export const getMyBodyProgress = asyncHandler(async (req: AuthRequest, res: Response) => {
  const data = await memberPortalService.listMyProgress(req.user?.id);
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, { data });
});

export const createMyBodyProgress = asyncHandler(async (req: AuthRequest, res: Response) => {
  const created = await memberPortalService.logMyProgress(req.user?.id, req.body);
  return sendSuccess(res, { statusCode: 201, data: created });
});

export const deleteMyBodyProgress = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await memberPortalService.deleteMyProgress(req.user?.id, String(req.params.entryId));
  return sendSuccess(res, { data: result });
});

export const getMyJournal = asyncHandler(async (req: AuthRequest, res: Response) => {
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const notes = await memberPortalService.listJournal(req.user?.id, search);
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, { data: notes, meta: { total: notes.length } });
});

export const createMyJournalNote = asyncHandler(async (req: AuthRequest, res: Response) => {
  const created = await memberPortalService.createJournal(req.user?.id, req.body);
  return sendSuccess(res, { statusCode: 201, data: created });
});

export const patchMyJournalNote = asyncHandler(async (req: AuthRequest, res: Response) => {
  const updated = await memberPortalService.updateJournal(req.user?.id, String(req.params.id), req.body);
  return sendSuccess(res, { data: updated });
});

export const deleteMyJournalNote = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await memberPortalService.deleteJournal(req.user?.id, String(req.params.id));
  return sendSuccess(res, { data: result });
});

export const exportMyPortalData = asyncHandler(async (req: AuthRequest, res: Response) => {
  const payload = await memberPortalService.exportMyData(req.user?.id);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="lakzee-training-backup-${new Date().toISOString().slice(0, 10)}.json"`
  );
  return res.status(200).send(JSON.stringify(payload, null, 2));
});
