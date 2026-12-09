import { createServer, type Server } from "node:http";
import { TaskFlow } from "@taskflow/sdk";
import { QueueConfig } from "@taskflow/server";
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
const note = "Shared operator note";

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

it("sets the description on the oldest queues, including a paused queue that still has a job, and leaves a matching or deleted queue alone", async () => {
  const ada = request.agent(server);
  const registered = await ada.post("/api/v1/auth/register").send({
    name: "Ada Lovelace",
    email: "ada.set-description@example.com",
    password,
  });
  expect(registered.status).toBe(201);
  const token = registered.body.data.accessToken as string;
  const asAda = (call: request.Test) => call.set("Authorization", `Bearer ${token}`);

  const project = await asAda(ada.post("/api/v1/projects")).send({ name: "Queues", environment: "development" });
  expect(project.status).toBe(201);
  const projectId = project.body.data.id as string;

  const presentBefore = await QueueConfig.find({ projectPublicId: projectId, deletedAt: null }).sort({ createdAt: 1, _id: 1 });
  const oldestId = presentBefore[0]?.publicId;
  if (!oldestId) throw new Error("Default queues were not created");
  const paused = await asAda(ada.post(`/api/v1/projects/${projectId}/queues/${oldestId}/pause`));
  expect(paused.status).toBe(200);

  const archive = await asAda(ada.post(`/api/v1/projects/${projectId}/queues`)).send({ name: "archive", description: note });
  expect(archive.status).toBe(201);
  const holding = await asAda(ada.post(`/api/v1/projects/${projectId}/queues`)).send({ name: "holding", description: "Holds a job" });
  expect(holding.status).toBe(201);
  const held = await asAda(ada.post(`/api/v1/projects/${projectId}/jobs`)).send({
    queue: "holding",
    name: "send-email",
    delayMs: 60_000,
    payload: { to: "user@example.com", subject: "Hold", body: "Hello" },
  });
  expect(held.status).toBe(201);
  const gone = await asAda(ada.post(`/api/v1/projects/${projectId}/queues`)).send({ name: "gone", description: "Retired lane" });
  expect(gone.status).toBe(201);
  const removed = await asAda(ada.delete(`/api/v1/projects/${projectId}/queues/${gone.body.data.id}`));
  expect(removed.status).toBe(200);

  const tooSmall = await asAda(ada.post(`/api/v1/projects/${projectId}/queues/description`)).send({ description: note, limit: 0 });
  expect(tooSmall.status).toBe(400);
  expect(tooSmall.body.error.code).toBe("VALIDATION_ERROR");
  const tooMany = await asAda(ada.post(`/api/v1/projects/${projectId}/queues/description`)).send({ description: note, limit: 51 });
  expect(tooMany.status).toBe(400);
  expect(tooMany.body.error.code).toBe("VALIDATION_ERROR");
  const tooLong = await asAda(ada.post(`/api/v1/projects/${projectId}/queues/description`)).send({ description: "n".repeat(281), limit: 1 });
  expect(tooLong.status).toBe(400);
  expect(tooLong.body.error.code).toBe("VALIDATION_ERROR");

  const reader = await asAda(ada.post(`/api/v1/projects/${projectId}/api-keys`)).send({ name: "reader", scopes: ["queues:read"] });
  const writer = await asAda(ada.post(`/api/v1/projects/${projectId}/api-keys`)).send({
    name: "writer",
    scopes: ["queues:read", "queues:write", "jobs:read", "jobs:write"],
  });
  expect(reader.status).toBe(201);
  expect(writer.status).toBe(201);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API did not bind a port");
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  const reading = new TaskFlow({ apiKey: reader.body.data.secret, baseUrl, projectId });
  await expect(reading.queues.setDescription({ description: note, limit: 1 })).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

  const present = await QueueConfig.find({ projectPublicId: projectId, deletedAt: null }).sort({ createdAt: 1, _id: 1 });
  const writing = new TaskFlow({ apiKey: writer.body.data.secret, baseUrl, projectId });
  const first = await writing.queues.setDescription({ description: note, limit: 1 });
  expect(first.data).toEqual({ updated: 1, skipped: 0, queueIds: [oldestId] });
  const before = present.find((queue) => queue.publicId === oldestId);
  const storedOldest = await QueueConfig.findOne({ publicId: oldestId });
  expect(storedOldest?.description).toBe(note);
  expect(storedOldest?.name).toBe(before?.name);
  expect(storedOldest?.concurrency).toBe(before?.concurrency);
  expect(storedOldest?.maxWaiting).toBe(before?.maxWaiting);
  expect(storedOldest?.rateLimit ?? null).toEqual(before?.rateLimit ?? null);
  expect(storedOldest?.isPaused).toBe(true);
  expect(storedOldest?.deletedAt).toBeUndefined();

  const changed = present.filter((queue) => queue.publicId !== oldestId && queue.description !== note).map((queue) => queue.publicId);
  const skipped = present.filter((queue) => queue.publicId === oldestId || queue.description === note);
  const second = await writing.queues.setDescription({ description: note, limit: 20 });
  expect(second.data.updated).toBe(changed.length);
  expect(second.data.skipped).toBe(skipped.length);
  expect([...second.data.queueIds].sort()).toEqual([...changed].sort());

  const storedHolding = await QueueConfig.findOne({ publicId: holding.body.data.id });
  expect(storedHolding?.description).toBe(note);
  expect(storedHolding?.name).toBe("holding");
  expect(storedHolding?.isPaused).toBe(false);
  const jobs = await writing.jobs.list({ queue: "holding", limit: 10 });
  expect(jobs.data.map((job) => job.id)).toContain(held.body.data.id);
  const storedArchive = await QueueConfig.findOne({ publicId: archive.body.data.id });
  expect(storedArchive?.description).toBe(note);
  expect(storedArchive?.name).toBe("archive");
  expect(storedArchive?.deletedAt).toBeUndefined();
  const storedGone = await QueueConfig.findOne({ publicId: gone.body.data.id });
  expect(storedGone?.deletedAt).toBeInstanceOf(Date);
  expect(storedGone?.description).toBe("Retired lane");
  expect(storedGone?.name).toBe("gone");

  const again = await writing.queues.setDescription({ description: note, limit: 20 });
  expect(again.data).toEqual({ updated: 0, skipped: present.length, queueIds: [] });

  const outsider = await request(server).post("/api/v1/auth/register").send({
    name: "Katherine Johnson",
    email: "katherine.set-description@example.com",
    password,
  });
  const hidden = await request(server)
    .post(`/api/v1/projects/${projectId}/queues/description`)
    .set("Authorization", `Bearer ${outsider.body.data.accessToken}`)
    .send({ description: note, limit: 1 });
  expect(hidden.status).toBe(404);
});
