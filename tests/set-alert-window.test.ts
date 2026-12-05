import { createServer, type Server } from "node:http";
import { AlertRule } from "@taskflow/server";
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
const halfHour = 30 * 60 * 1000;
const quarterHour = 15 * 60 * 1000;
const hour = 60 * 60 * 1000;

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

it("sets the window on the oldest failure-rate rules, including a paused one, and leaves another type or a deleted rule alone", async () => {
  const ada = request.agent(server);
  const registered = await ada.post("/api/v1/auth/register").send({
    name: "Ada Lovelace",
    email: "ada.set-window@example.com",
    password,
  });
  expect(registered.status).toBe(201);
  const token = registered.body.data.accessToken as string;
  const asAda = (call: request.Test) => call.set("Authorization", `Bearer ${token}`);

  const project = await asAda(ada.post("/api/v1/projects")).send({ name: "Alerts", environment: "development" });
  expect(project.status).toBe(201);
  const projectId = project.body.data.id as string;

  const oldest = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules`)).send({
    type: "failure.rate",
    name: "Morning failures",
    queue: "emails",
    threshold: 20,
  });
  expect(oldest.status).toBe(201);
  const later = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules`)).send({
    type: "failure.rate",
    name: "Evening failures",
    queue: "reports",
    threshold: 25,
    minSamples: 8,
  });
  expect(later.status).toBe(201);
  const matching = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules`)).send({
    type: "failure.rate",
    name: "Steady failures",
    queue: "notifications",
    threshold: 10,
    windowMs: halfHour,
  });
  expect(matching.status).toBe(201);
  const backlog = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules`)).send({
    type: "queue.backlog",
    name: "Email backlog",
    queue: "emails",
    threshold: 100,
  });
  expect(backlog.status).toBe(201);
  const running = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules`)).send({
    type: "job.long_running",
    name: "Slow report",
    queue: "reports",
    threshold: 60_000,
  });
  expect(running.status).toBe(201);
  const quiet = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules`)).send({
    type: "worker.offline",
    name: "Quiet worker",
  });
  expect(quiet.status).toBe(201);
  const removed = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules`)).send({
    type: "failure.rate",
    name: "Retired failures",
    threshold: 40,
  });
  expect(removed.status).toBe(201);

  const paused = await asAda(ada.patch(`/api/v1/projects/${projectId}/alerts/rules/${oldest.body.data.id}`)).send({ enabled: false });
  expect(paused.status).toBe(200);
  const silenced = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules/${quiet.body.data.id}/silence`)).send({ durationMs: hour });
  expect(silenced.status).toBe(200);
  const silencedUntil = (await AlertRule.findOne({ publicId: quiet.body.data.id }))?.silencedUntil?.getTime();
  const deleted = await asAda(ada.delete(`/api/v1/projects/${projectId}/alerts/rules/${removed.body.data.id}`));
  expect(deleted.status).toBe(200);

  const tooSmall = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules/window`)).send({ windowMs: halfHour, limit: 0 });
  expect(tooSmall.status).toBe(400);
  expect(tooSmall.body.error.code).toBe("VALIDATION_ERROR");
  const tooMany = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules/window`)).send({ windowMs: halfHour, limit: 51 });
  expect(tooMany.status).toBe(400);
  expect(tooMany.body.error.code).toBe("VALIDATION_ERROR");
  const tooLow = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules/window`)).send({ windowMs: 59_999, limit: 1 });
  expect(tooLow.status).toBe(400);
  expect(tooLow.body.error.code).toBe("VALIDATION_ERROR");
  const tooHigh = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules/window`)).send({ windowMs: 24 * 60 * 60 * 1000 + 1, limit: 1 });
  expect(tooHigh.status).toBe(400);
  expect(tooHigh.body.error.code).toBe("VALIDATION_ERROR");

  const reader = await asAda(ada.post(`/api/v1/projects/${projectId}/api-keys`)).send({ name: "reader", scopes: ["jobs:read"] });
  const writer = await asAda(ada.post(`/api/v1/projects/${projectId}/api-keys`)).send({
    name: "writer",
    scopes: ["jobs:read", "jobs:write", "analytics:read"],
  });
  expect(reader.status).toBe(201);
  expect(writer.status).toBe(201);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API did not bind a port");
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  const reading = new TaskFlow({ apiKey: reader.body.data.secret, baseUrl, projectId });
  await expect(reading.alerts.rules.setWindow({ windowMs: halfHour, limit: 1 })).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

  const writing = new TaskFlow({ apiKey: writer.body.data.secret, baseUrl, projectId });
  const first = await writing.alerts.rules.setWindow({ windowMs: halfHour, limit: 1 });
  expect(first.data).toEqual({ updated: 1, skipped: 0, ruleIds: [oldest.body.data.id] });
  const storedOldest = await AlertRule.findOne({ publicId: oldest.body.data.id });
  expect(storedOldest?.windowMs).toBe(halfHour);
  expect(storedOldest?.enabled).toBe(false);
  expect(storedOldest?.name).toBe("Morning failures");
  expect(storedOldest?.type).toBe("failure.rate");
  expect(storedOldest?.queueName).toBe("emails");
  expect(storedOldest?.threshold).toBe(20);
  expect(storedOldest?.minSamples).toBe(5);
  expect(storedOldest?.cooldownMs).toBe(quarterHour);
  expect(storedOldest?.deletedAt).toBeUndefined();
  const storedLater = await AlertRule.findOne({ publicId: later.body.data.id });
  expect(storedLater?.windowMs).toBe(quarterHour);

  const second = await writing.alerts.rules.setWindow({ windowMs: halfHour, limit: 20 });
  expect(second.data).toEqual({ updated: 1, skipped: 5, ruleIds: [later.body.data.id] });
  const storedLaterAfter = await AlertRule.findOne({ publicId: later.body.data.id });
  expect(storedLaterAfter?.windowMs).toBe(halfHour);
  expect(storedLaterAfter?.name).toBe("Evening failures");
  expect(storedLaterAfter?.threshold).toBe(25);
  expect(storedLaterAfter?.minSamples).toBe(8);
  expect(storedLaterAfter?.cooldownMs).toBe(quarterHour);
  expect(storedLaterAfter?.enabled).toBe(true);
  expect(storedLaterAfter?.queueName).toBe("reports");
  const storedMatching = await AlertRule.findOne({ publicId: matching.body.data.id });
  expect(storedMatching?.windowMs).toBe(halfHour);
  expect(storedMatching?.name).toBe("Steady failures");
  expect(storedMatching?.threshold).toBe(10);
  const storedBacklog = await AlertRule.findOne({ publicId: backlog.body.data.id });
  expect(storedBacklog?.type).toBe("queue.backlog");
  expect(storedBacklog?.windowMs ?? null).toBeNull();
  expect(storedBacklog?.threshold).toBe(100);
  const storedRunning = await AlertRule.findOne({ publicId: running.body.data.id });
  expect(storedRunning?.type).toBe("job.long_running");
  expect(storedRunning?.windowMs ?? null).toBeNull();
  expect(storedRunning?.threshold).toBe(60_000);
  const storedQuiet = await AlertRule.findOne({ publicId: quiet.body.data.id });
  expect(storedQuiet?.type).toBe("worker.offline");
  expect(storedQuiet?.windowMs ?? null).toBeNull();
  expect(storedQuiet?.silencedUntil?.getTime()).toBe(silencedUntil);
  expect(storedQuiet?.enabled).toBe(true);
  const storedGone = await AlertRule.findOne({ publicId: removed.body.data.id });
  expect(storedGone?.deletedAt).toBeInstanceOf(Date);
  expect(storedGone?.windowMs).toBe(quarterHour);
  expect(storedGone?.name).toBe("Retired failures");
  expect(storedGone?.threshold).toBe(40);

  const again = await writing.alerts.rules.setWindow({ windowMs: halfHour, limit: 20 });
  expect(again.data).toEqual({ updated: 0, skipped: 6, ruleIds: [] });

  const outsider = await request(server).post("/api/v1/auth/register").send({
    name: "Katherine Johnson",
    email: "katherine.set-window@example.com",
    password,
  });
  const hidden = await request(server)
    .post(`/api/v1/projects/${projectId}/alerts/rules/window`)
    .set("Authorization", `Bearer ${outsider.body.data.accessToken}`)
    .send({ windowMs: halfHour, limit: 1 });
  expect(hidden.status).toBe(404);
});
