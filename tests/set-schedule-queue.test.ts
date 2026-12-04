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

it("moves the oldest schedules onto one queue, including a paused one, and leaves a matching or deleted schedule alone", async () => {
  const ada = request.agent(server);
  const registered = await ada.post("/api/v1/auth/register").send({
    name: "Ada Lovelace",
    email: "ada.set-queue@example.com",
    password,
  });
  expect(registered.status).toBe(201);
  const token = registered.body.data.accessToken as string;
  const asAda = (call: request.Test) => call.set("Authorization", `Bearer ${token}`);

  const project = await asAda(ada.post("/api/v1/projects")).send({ name: "Reports", environment: "development" });
  expect(project.status).toBe(201);
  const projectId = project.body.data.id as string;

  async function create(name: string, queue = "reports") {
    const created = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules`)).send({
      name,
      queue,
      handler: "generate-report",
      cron: "0 9 * * *",
      timeZone: "UTC",
      payload,
    });
    expect(created.status).toBe(201);
    return created.body.data as { id: string; nextRunAt: string; queue: string; handler: string; cron: string; name: string; backoffType: string; backoffDelayMs: number; priority: string; maxAttempts: number; timeoutMs: number };
  }

  const oldest = await create("Morning report");
  const later = await create("Evening report");
  const matching = await create("Mail report", "emails");
  const removed = await create("Retired report");
  expect(oldest.queue).toBe("reports");
  const pausedOne = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules/${oldest.id}/pause`));
  expect(pausedOne.status).toBe(200);
  const deleted = await asAda(ada.delete(`/api/v1/projects/${projectId}/schedules/${removed.id}`));
  expect(deleted.status).toBe(200);

  const tooSmall = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules/queue`)).send({ queue: "emails", limit: 0 });
  expect(tooSmall.status).toBe(400);
  expect(tooSmall.body.error.code).toBe("VALIDATION_ERROR");
  const tooMany = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules/queue`)).send({ queue: "emails", limit: 51 });
  expect(tooMany.status).toBe(400);
  expect(tooMany.body.error.code).toBe("VALIDATION_ERROR");
  const badName = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules/queue`)).send({ queue: "Emails", limit: 1 });
  expect(badName.status).toBe(400);
  expect(badName.body.error.code).toBe("VALIDATION_ERROR");
  const missing = await asAda(ada.post(`/api/v1/projects/${projectId}/schedules/queue`)).send({ queue: "missing", limit: 1 });
  expect(missing.status).toBe(404);
  expect(missing.body.error.code).toBe("QUEUE_NOT_FOUND");
  const untouched = await Schedule.findOne({ publicId: oldest.id });
  expect(untouched?.queueName).toBe("reports");

  const reader = await asAda(ada.post(`/api/v1/projects/${projectId}/api-keys`)).send({ name: "reader", scopes: ["jobs:read"] });
  const writer = await asAda(ada.post(`/api/v1/projects/${projectId}/api-keys`)).send({ name: "writer", scopes: ["jobs:read", "jobs:write"] });
  expect(reader.status).toBe(201);
  expect(writer.status).toBe(201);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API did not bind a port");
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  const reading = new TaskFlow({ apiKey: reader.body.data.secret, baseUrl, projectId });
  await expect(reading.schedules.setQueue({ queue: "emails", limit: 1 })).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

  const writing = new TaskFlow({ apiKey: writer.body.data.secret, baseUrl, projectId });
  const first = await writing.schedules.setQueue({ queue: "emails", limit: 1 });
  expect(first.data).toEqual({ updated: 1, skipped: 0, scheduleIds: [oldest.id] });
  const storedOldest = await Schedule.findOne({ publicId: oldest.id });
  expect(storedOldest?.queueName).toBe("emails");
  expect(storedOldest?.handler).toBe("generate-report");
  expect(storedOldest?.payload).toMatchObject(payload);
  expect(storedOldest?.paused).toBe(true);
  expect(storedOldest?.cron).toBe("0 9 * * *");
  expect(storedOldest?.timeZone).toBe("UTC");
  expect(storedOldest?.timeoutMs).toBe(oldest.timeoutMs);
  expect(storedOldest?.maxAttempts).toBe(oldest.maxAttempts);
  expect(storedOldest?.priority).toBe("medium");
  expect(storedOldest?.backoffType).toBe(oldest.backoffType);
  expect(storedOldest?.backoffDelayMs).toBe(oldest.backoffDelayMs);
  expect(storedOldest?.name).toBe("Morning report");
  expect(storedOldest?.deletedAt).toBeUndefined();
  expect(storedOldest?.nextRunAt.toISOString()).toBe(oldest.nextRunAt);
  const storedLater = await Schedule.findOne({ publicId: later.id });
  expect(storedLater?.queueName).toBe("reports");

  const second = await writing.schedules.setQueue({ queue: "emails", limit: 20 });
  expect(second.data).toEqual({ updated: 1, skipped: 2, scheduleIds: [later.id] });
  const storedLaterAfter = await Schedule.findOne({ publicId: later.id });
  expect(storedLaterAfter?.queueName).toBe("emails");
  expect(storedLaterAfter?.handler).toBe(later.handler);
  expect(storedLaterAfter?.paused).toBe(false);
  expect(storedLaterAfter?.cron).toBe(later.cron);
  expect(storedLaterAfter?.priority).toBe("medium");
  expect(storedLaterAfter?.name).toBe(later.name);
  expect(storedLaterAfter?.nextRunAt.toISOString()).toBe(later.nextRunAt);
  const storedMatching = await Schedule.findOne({ publicId: matching.id });
  expect(storedMatching?.queueName).toBe("emails");
  expect(storedMatching?.nextRunAt.toISOString()).toBe(matching.nextRunAt);
  expect(storedMatching?.name).toBe("Mail report");
  const storedGone = await Schedule.findOne({ publicId: removed.id });
  expect(storedGone?.deletedAt).toBeInstanceOf(Date);
  expect(storedGone?.queueName).toBe("reports");
  expect(storedGone?.name).toBe("Retired report");

  const again = await writing.schedules.setQueue({ queue: "emails", limit: 20 });
  expect(again.data).toEqual({ updated: 0, skipped: 3, scheduleIds: [] });

  const outsider = await request(server).post("/api/v1/auth/register").send({
    name: "Katherine Johnson",
    email: "katherine.set-queue@example.com",
    password,
  });
  const hidden = await request(server)
    .post(`/api/v1/projects/${projectId}/schedules/queue`)
    .set("Authorization", `Bearer ${outsider.body.data.accessToken}`)
    .send({ queue: "emails", limit: 1 });
  expect(hidden.status).toBe(404);
});
