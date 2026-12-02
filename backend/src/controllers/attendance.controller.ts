import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { asyncHandler } from '../middlewares/error.middleware';
import { attendanceService } from '../services/attendance.service';
import { sendSuccess } from '../utils/response';

function extractAttendanceIdentifier(body: Record<string, unknown>): unknown {
  return body.lakzeeId ?? body.qrToken ?? body.memberId ?? body.identifier;
}

export const checkIn = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await attendanceService.checkIn(
    extractAttendanceIdentifier(req.body ?? {}),
    new Date(),
    req.tenant
  );
  return sendSuccess(res, {
    statusCode: 201,
    message: `Checked in ${result.memberName}`,
    data: result.attendance,
  });
});

export const getTodayAttendance = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { start, end } = req.validated?.query ?? req.query;
  const { logs, cached, dayStart, dayEnd } = await attendanceService.listTodayAttendance(
    start,
    end,
    req.tenant?.branchId
  );
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, {
    data: logs,
    meta: {
      total: logs.length,
      cached,
      branchId: req.tenant?.branchId ?? 'all',
      dayStart,
      dayEnd,
    },
  });
});

export const checkOut = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await attendanceService.checkOut(
    extractAttendanceIdentifier(req.body ?? {}),
    new Date(),
    req.tenant
  );
  return sendSuccess(res, {
    message: `Checked out ${result.memberName}`,
    data: result.attendance,
  });
});
