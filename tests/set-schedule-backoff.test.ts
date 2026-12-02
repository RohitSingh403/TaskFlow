import { createServer, type Server } from "node:http";
import { Schedule } from "@taskflow/server";
import { TaskFlow } from "@taskflow/sdk";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";

process.env.NODE_ENV = "test";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/taskflow_test";
process.env.REDIS_URL = "redis://127.0.0.1:6379/1";
process.env.BULL_PREFIX = "taskflow_test";
process.env.JWT_ACCESS_SECRET = "test-access-secret-value";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret-value";
process.env.CORS_ORIGIN = "http://localhost:5173";
process.env.LOG_LEVEL = "error";

const password = "correcthorsebattery1";
const payload = { reportType: "sales", format: "pdf", rangeDays: 7 };

let server: Server;
let disconnect: (() => Promise<void>) | undefined;

beforeAll(async () => {
  const { createApp } = await import("../apps/api/src/app.ts");
  const { connectInfrastructure, disconnectInfrastructure } = await import("../apps/api/src/infrastructure.ts");
  const { prepareAuth } = await import("../apps/api/src/modules/auth/auth.service.ts");

  await mongoose.connect(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: 5_000 });
  await mongoose.connection.dropDatabase();
  await connectInfrastructure();
  await prepareAuth();
  const app = createApp();
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  disconnect = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectInfrastructure();
  };
}, 40_000);

afterAll(async () => {
  await disconnect?.();
});

it("sets the retry wait on the oldest schedules, including a paused one, and leaves a matching or deleted schedule alone", async () => {
  const ada = request.agent(server);
  const registered = await ada.post("/api/v1/auth/register").send({
    name: "Ada Lovelace",
    email: "ada.set-backoff@example.com",
    password,
  });
  expect(registered.status).toBe(201);
  const token = registered.body.data.accessToken as string;
  const asAda = (call: request.Test) => call.set("Authorization", `Bearer ${token}`);

  const project = await asAda(ada.post("/api/v1/projects")).send({ name: "Reports", environment: "development" });
  expect(project.status).toBe(201);
  const projectId = project.body.data.id as string;

  async function create(name: string, backoffDelayMs?: number) {
    const created = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules`)).send({
      name,
      queue: "reports",
      handler: "generate-report",
      cron: "0 9 * * *",
      timeZone: "UTC",
      payload,
      ...(backoffDelayMs === undefined ? {} : { backoffDelayMs }),
    });
    expect(created.status).toBe(201);
    return created.body.data as { id: string; nextRunAt: string; backoffDelayMs: number; priority: string; maxAttempts: number; timeoutMs: number; timeZone: string; cron: string; name: string };
  }

  const oldest = await create("Morning report");
  const later = await create("Evening report");
  const matching = await create("Slow report", 10_000);
  const removed = await create("Retired report");
  expect(oldest.backoffDelayMs).toBe(5_000);
  const pausedOne = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules/${oldest.id}/pause`));
  expect(pausedOne.status).toBe(200);
  const deleted = await asAda(ada.delete(`/api/v1/projects/${projectId}/schedules/${removed.id}`));
  expect(deleted.status).toBe(200);

  const tooSmall = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules/backoff`)).send({ backoffDelayMs: 10_000, limit: 0 });
  expect(tooSmall.status).toBe(400);
  expect(tooSmall.body.error.code).toBe("VALIDATION_ERROR");
  const tooMany = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules/backoff`)).send({ backoffDelayMs: 10_000, limit: 51 });
  expect(tooMany.status).toBe(400);
  expect(tooMany.body.error.code).toBe("VALIDATION_ERROR");
  const tooLow = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules/backoff`)).send({ backoffDelayMs: -1, limit: 1 });
  expect(tooLow.status).toBe(400);
  expect(tooLow.body.error.code).toBe("VALIDATION_ERROR");
  const tooHigh = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules/backoff`)).send({ backoffDelayMs: 86_400_001, limit: 1 });
  expect(tooHigh.status).toBe(400);
  expect(tooHigh.body.error.code).toBe("VALIDATION_ERROR");

  const reader = await asAda(ada.post(`/api/v1/projects/${projectId}/api-keys`)).send({ name: "reader", scopes: ["jobs:read"] });
  const writer = await asAda(ada.post(`/api/v1/projects/${projectId}/api-keys`)).send({ name: "writer", scopes: ["jobs:read", "jobs:write"] });
  expect(reader.status).toBe(201);
  expect(writer.status).toBe(201);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API did not bind a port");
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  const reading = new TaskFlow({ apiKey: reader.body.data.secret, baseUrl, projectId });
  await expect(reading.schedules.setBackoff({ backoffDelayMs: 10_000, limit: 1 })).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

  const writing = new TaskFlow({ apiKey: writer.body.data.secret, baseUrl, projectId });
  const first = await writing.schedules.setBackoff({ backoffDelayMs: 10_000, limit: 1 });
  expect(first.data).toEqual({ updated: 1, skipped: 0, scheduleIds: [oldest.id] });
  const storedOldest = await Schedule.findOne({ publicId: oldest.id });
  expect(storedOldest?.backoffDelayMs).toBe(10_000);
  expect(storedOldest?.backoffType).toBe("exponential");
  expect(storedOldest?.paused).toBe(true);
  expect(storedOldest?.cron).toBe("0 9 * * *");
  expect(storedOldest?.timeZone).toBe("UTC");
  expect(storedOldest?.timeoutMs).toBe(oldest.timeoutMs);
  expect(storedOldest?.maxAttempts).toBe(oldest.maxAttempts);
  expect(storedOldest?.priority).toBe("medium");
  expect(storedOldest?.name).toBe("Morning report");
  expect(storedOldest?.queueName).toBe("reports");
  expect(storedOldest?.handler).toBe("generate-report");
  expect(storedOldest?.payload).toMatchObject(payload);
  expect(storedOldest?.deletedAt).toBeUndefined();
  expect(storedOldest?.nextRunAt.toISOString()).toBe(oldest.nextRunAt);
  const storedLater = await Schedule.findOne({ publicId: later.id });
  expect(storedLater?.backoffDelayMs).toBe(5_000);

  const second = await writing.schedules.setBackoff({ backoffDelayMs: 10_000, limit: 20 });
  expect(second.data).toEqual({ updated: 1, skipped: 2, scheduleIds: [later.id] });
  const storedLaterAfter = await Schedule.findOne({ publicId: later.id });
  expect(storedLaterAfter?.backoffDelayMs).toBe(10_000);
  expect(storedLaterAfter?.backoffType).toBe("exponential");
  expect(storedLaterAfter?.paused).toBe(false);
  expect(storedLaterAfter?.cron).toBe(later.cron);
  expect(storedLaterAfter?.priority).toBe("medium");
  expect(storedLaterAfter?.name).toBe(later.name);
  expect(storedLaterAfter?.nextRunAt.toISOString()).toBe(later.nextRunAt);
  const storedMatching = await Schedule.findOne({ publicId: matching.id });
  expect(storedMatching?.backoffDelayMs).toBe(10_000);
  expect(storedMatching?.nextRunAt.toISOString()).toBe(matching.nextRunAt);
  expect(storedMatching?.name).toBe("Slow report");
  const storedGone = await Schedule.findOne({ publicId: removed.id });
  expect(storedGone?.deletedAt).toBeInstanceOf(Date);
  expect(storedGone?.backoffDelayMs).toBe(5_000);
  expect(storedGone?.name).toBe("Retired report");

  const again = await writing.schedules.setBackoff({ backoffDelayMs: 10_000, limit: 20 });
  expect(again.data).toEqual({ updated: 0, skipped: 3, scheduleIds: [] });

  const cleared = await writing.schedules.setBackoff({ backoffDelayMs: 0, limit: 1 });
  expect(cleared.data).toEqual({ updated: 1, skipped: 0, scheduleIds: [oldest.id] });
  const storedCleared = await Schedule.findOne({ publicId: oldest.id });
  expect(storedCleared?.backoffDelayMs).toBe(0);
  expect(storedCleared?.paused).toBe(true);
  expect(storedCleared?.nextRunAt.toISOString()).toBe(oldest.nextRunAt);

  const outsider = await request(server).post("/api/v1/auth/register").send({
    name: "Katherine Johnson",
    email: "katherine.set-backoff@example.com",
    password,
  });
  const hidden = await request(server)
    .post(`/api/v1/projects/${projectId}/schedules/backoff`)
    .set("Authorization", `Bearer ${outsider.body.data.accessToken}`)
    .send({ backoffDelayMs: 10_000, limit: 1 });
  expect(hidden.status).toBe(404);
});
