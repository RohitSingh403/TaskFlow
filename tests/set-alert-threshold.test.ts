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

it("sets the threshold on the oldest rules, including a paused one, and leaves a matching, incompatible, or deleted rule alone", async () => {
  const ada = request.agent(server);
  const registered = await ada.post("/api/v1/auth/register").send({
    name: "Ada Lovelace",
    email: "ada.set-threshold@example.com",
    password,
  });
  expect(registered.status).toBe(201);
  const token = registered.body.data.accessToken as string;
  const asAda = (call: request.Test) => call.set("Authorization", `Bearer ${token}`);

  const project = await asAda(ada.post("/api/v1/projects")).send({ name: "Alerts", environment: "development" });
  expect(project.status).toBe(201);
  const projectId = project.body.data.id as string;

  const oldest = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules`)).send({
    type: "queue.backlog",
    name: "Morning backlog",
    queue: "emails",
    threshold: 100,
  });
  expect(oldest.status).toBe(201);
  const later = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules`)).send({
    type: "failure.rate",
    name: "Email failures",
    queue: "emails",
    threshold: 20,
  });
  expect(later.status).toBe(201);
  const matching = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules`)).send({
    type: "queue.backlog",
    name: "Steady backlog",
    queue: "reports",
    threshold: 50,
  });
  expect(matching.status).toBe(201);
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
    type: "queue.backlog",
    name: "Retired backlog",
    queue: "notifications",
    threshold: 80,
  });
  expect(removed.status).toBe(201);

  const paused = await asAda(ada.patch(`/api/v1/projects/${projectId}/alerts/rules/${oldest.body.data.id}`)).send({ enabled: false });
  expect(paused.status).toBe(200);
  const silenced = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules/${quiet.body.data.id}/silence`)).send({ durationMs: hour });
  expect(silenced.status).toBe(200);
  const silencedUntil = (await AlertRule.findOne({ publicId: quiet.body.data.id }))?.silencedUntil?.getTime();
  const deleted = await asAda(ada.delete(`/api/v1/projects/${projectId}/alerts/rules/${removed.body.data.id}`));
  expect(deleted.status).toBe(200);

  const tooSmall = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules/threshold`)).send({ threshold: 50, limit: 0 });
  expect(tooSmall.status).toBe(400);
  expect(tooSmall.body.error.code).toBe("VALIDATION_ERROR");
  const tooMany = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules/threshold`)).send({ threshold: 50, limit: 51 });
  expect(tooMany.status).toBe(400);
  expect(tooMany.body.error.code).toBe("VALIDATION_ERROR");
  const tooLow = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules/threshold`)).send({ threshold: 0, limit: 1 });
  expect(tooLow.status).toBe(400);
  expect(tooLow.body.error.code).toBe("VALIDATION_ERROR");
  const tooHigh = await asAda(ada.post(`/api/v1/projects/${projectId}/alerts/rules/threshold`)).send({ threshold: 24 * 60 * 60 * 1000 + 1, limit: 1 });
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
  await expect(reading.alerts.rules.setThreshold({ threshold: 50, limit: 1 })).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

  const writing = new TaskFlow({ apiKey: writer.body.data.secret, baseUrl, projectId });
  const first = await writing.alerts.rules.setThreshold({ threshold: 50, limit: 1 });
  expect(first.data).toEqual({ updated: 1, skipped: 0, ruleIds: [oldest.body.data.id] });
  const storedOldest = await AlertRule.findOne({ publicId: oldest.body.data.id });
  expect(storedOldest?.threshold).toBe(50);
  expect(storedOldest?.enabled).toBe(false);
  expect(storedOldest?.name).toBe("Morning backlog");
  expect(storedOldest?.type).toBe("queue.backlog");
  expect(storedOldest?.queueName).toBe("emails");
  expect(storedOldest?.cooldownMs).toBe(15 * 60 * 1000);
  expect(storedOldest?.deletedAt).toBeUndefined();
  const storedLater = await AlertRule.findOne({ publicId: later.body.data.id });
  expect(storedLater?.threshold).toBe(20);

  const second = await writing.alerts.rules.setThreshold({ threshold: 50, limit: 20 });
  expect(second.data).toEqual({ updated: 1, skipped: 4, ruleIds: [later.body.data.id] });
  const storedLaterAfter = await AlertRule.findOne({ publicId: later.body.data.id });
  expect(storedLaterAfter?.threshold).toBe(50);
  expect(storedLaterAfter?.name).toBe("Email failures");
  expect(storedLaterAfter?.type).toBe("failure.rate");
  expect(storedLaterAfter?.enabled).toBe(true);
  expect(storedLaterAfter?.cooldownMs).toBe(15 * 60 * 1000);
  const storedMatching = await AlertRule.findOne({ publicId: matching.body.data.id });
  expect(storedMatching?.threshold).toBe(50);
  expect(storedMatching?.name).toBe("Steady backlog");
  const storedRunning = await AlertRule.findOne({ publicId: running.body.data.id });
  expect(storedRunning?.threshold).toBe(60_000);
  expect(storedRunning?.name).toBe("Slow report");
  expect(storedRunning?.type).toBe("job.long_running");
  const storedQuiet = await AlertRule.findOne({ publicId: quiet.body.data.id });
  expect(storedQuiet?.threshold).toBe(0);
  expect(storedQuiet?.type).toBe("worker.offline");
  expect(storedQuiet?.silencedUntil?.getTime()).toBe(silencedUntil);
  expect(storedQuiet?.enabled).toBe(true);
  const storedGone = await AlertRule.findOne({ publicId: removed.body.data.id });
  expect(storedGone?.deletedAt).toBeInstanceOf(Date);
  expect(storedGone?.threshold).toBe(80);
  expect(storedGone?.name).toBe("Retired backlog");

  const again = await writing.alerts.rules.setThreshold({ threshold: 50, limit: 20 });
  expect(again.data).toEqual({ updated: 0, skipped: 5, ruleIds: [] });

  const outsider = await request(server).post("/api/v1/auth/register").send({
    name: "Katherine Johnson",
    email: "katherine.set-threshold@example.com",
    password,
  });
  const hidden = await request(server)
    .post(`/api/v1/projects/${projectId}/alerts/rules/threshold`)
    .set("Authorization", `Bearer ${outsider.body.data.accessToken}`)
    .send({ threshold: 50, limit: 1 });
  expect(hidden.status).toBe(404);
});
