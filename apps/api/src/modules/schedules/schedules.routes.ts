import { deleteSchedulesSchema, pauseSchedulesSchema, resumeSchedulesSchema, runSchedulesSchema, scheduleSchema, setScheduleAttemptsSchema, setScheduleBackoffSchema, setScheduleBackoffTypeSchema, setScheduleCronSchema, setScheduleDescriptionSchema, setSchedulePayloadSchema, setSchedulePrioritySchema, setScheduleQueueSchema, setScheduleTimeZoneSchema, setScheduleTimeoutSchema, updateScheduleSchema } from "@taskflow/shared";
import { Router } from "express";
import { toJob, toSchedule } from "../../dto.js";
import { sendCreated, sendOk } from "../../http.js";
import { requireAuth } from "../../middleware/auth.js";
import { asyncHandler, requireScope, validateBody } from "../../middleware/common.js";
import { loadProject } from "../../middleware/project.js";
import { readLimiter, writeLimiter } from "../../rate-limit.js";
import { createSchedule, deleteSchedule, deleteSchedules, getSchedule, listSchedules, pauseSchedules, resumeSchedules, runSchedules, setScheduleAttempts, setScheduleBackoffTypes, setScheduleBackoffs, setScheduleCrons, setScheduleDescriptions, setSchedulePayloads, setSchedulePaused, setSchedulePriorities, setScheduleQueues, setScheduleTimeZones, setScheduleTimeouts, triggerSchedule, updateSchedule } from "./schedules.service.js";

export const scheduleRouter = Router({ mergeParams: true });

scheduleRouter.use(requireAuth, loadProject, readLimiter);

scheduleRouter.get(
  "/",
  requireScope("jobs:read"),
  asyncHandler(async (req, res) => {
    sendOk(res, (await listSchedules(req.project!)).map(toSchedule));
  }),
);

scheduleRouter.post(
  "/",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(scheduleSchema),
  asyncHandler(async (req, res) => {
    const schedule = await createSchedule(req.project!, req.body, req.auth!);
    sendCreated(res, toSchedule(schedule));
  }),
);

scheduleRouter.post(
  "/pause",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(pauseSchedulesSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await pauseSchedules(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/resume",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(resumeSchedulesSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await resumeSchedules(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/run",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(runSchedulesSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await runSchedules(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/delete",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(deleteSchedulesSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await deleteSchedules(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/timezone",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(setScheduleTimeZoneSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await setScheduleTimeZones(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/timeout",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(setScheduleTimeoutSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await setScheduleTimeouts(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/attempts",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(setScheduleAttemptsSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await setScheduleAttempts(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/priority",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(setSchedulePrioritySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await setSchedulePriorities(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/backoff",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(setScheduleBackoffSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await setScheduleBackoffs(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/backoff-type",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(setScheduleBackoffTypeSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await setScheduleBackoffTypes(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/queue",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(setScheduleQueueSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await setScheduleQueues(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/cron",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(setScheduleCronSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await setScheduleCrons(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/payload",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(setSchedulePayloadSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await setSchedulePayloads(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.post(
  "/description",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(setScheduleDescriptionSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await setScheduleDescriptions(req.project!, req.body, req.auth!));
  }),
);

scheduleRouter.get(
  "/:scheduleId",
  requireScope("jobs:read"),
  asyncHandler(async (req, res) => {
    sendOk(res, toSchedule(await getSchedule(req.project!, String(req.params.scheduleId))));
  }),
);

scheduleRouter.patch(
  "/:scheduleId",
  writeLimiter,
  requireScope("jobs:write"),
  validateBody(updateScheduleSchema),
  asyncHandler(async (req, res) => {
    const schedule = await getSchedule(req.project!, String(req.params.scheduleId));
    sendOk(res, toSchedule(await updateSchedule(req.project!, schedule, req.body, req.auth!)));
  }),
);

scheduleRouter.post(
  "/:scheduleId/run",
  writeLimiter,
  requireScope("jobs:write"),
  asyncHandler(async (req, res) => {
    const schedule = await getSchedule(req.project!, String(req.params.scheduleId));
    const job = await triggerSchedule(req.project!, schedule, req.auth!);
    sendCreated(res, toJob(job));
  }),
);

scheduleRouter.post(
  "/:scheduleId/pause",
  writeLimiter,
  requireScope("jobs:write"),
  asyncHandler(async (req, res) => {
    const schedule = await getSchedule(req.project!, String(req.params.scheduleId));
    sendOk(res, toSchedule(await setSchedulePaused(req.project!, schedule, true, req.auth!)));
  }),
);

scheduleRouter.post(
  "/:scheduleId/resume",
  writeLimiter,
  requireScope("jobs:write"),
  asyncHandler(async (req, res) => {
    const schedule = await getSchedule(req.project!, String(req.params.scheduleId));
    sendOk(res, toSchedule(await setSchedulePaused(req.project!, schedule, false, req.auth!)));
  }),
);

scheduleRouter.delete(
  "/:scheduleId",
  writeLimiter,
  requireScope("jobs:write"),
  asyncHandler(async (req, res) => {
    const schedule = await getSchedule(req.project!, String(req.params.scheduleId));
    await deleteSchedule(req.project!, schedule, req.auth!);
    sendOk(res, { id: schedule.publicId, deleted: true });
  }),
);
