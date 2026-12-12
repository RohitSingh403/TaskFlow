export const API_PREFIX = "/api/v1";
export const EVENTS_CHANNEL = "taskflow:events";

export const HEARTBEAT_ONLINE_MS = 15_000;
export const HEARTBEAT_UNHEALTHY_MS = 45_000;

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;
export const MAX_PAYLOAD_BYTES = 256 * 1024;
export const DEFAULT_MAX_WAITING = 10_000;
export const MAX_SCHEDULES_PER_PROJECT = 50;
export const MAX_WORKFLOWS_PER_PROJECT = 20;
export const MAX_ALERT_RULES_PER_PROJECT = 20;
export const DEFAULT_ALERT_COOLDOWN_MS = 15 * 60 * 1000;
export const ALERT_TYPES = ["queue.backlog", "failure.rate", "worker.offline", "job.long_running"] as const;
export type AlertType = (typeof ALERT_TYPES)[number];
export const ALERT_STATUSES = ["open", "resolved"] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];
export const WEBHOOK_EVENTS = ["job.completed", "job.failed", "job.cancelled", "alert.fired"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
export const WEBHOOK_TEST_EVENT = "webhook.test" as const;
export const WEBHOOK_DELIVERY_EVENTS = [...WEBHOOK_EVENTS, WEBHOOK_TEST_EVENT] as const;
export type WebhookDeliveryEvent = (typeof WEBHOOK_DELIVERY_EVENTS)[number];
export const MAX_WEBHOOKS_PER_PROJECT = 10;
export const MAX_PROJECT_MEMBERS = 20;
export const DEAD_LETTER_RETRY_LIMIT = 50;
export const CANCEL_QUEUED_LIMIT = 50;
export const PROMOTE_DELAYED_LIMIT = 50;
export const QUEUED_PRIORITY_LIMIT = 50;
export const MOVE_QUEUED_LIMIT = 50;
export const RESCHEDULE_QUEUED_LIMIT = 50;
export const PAUSE_SCHEDULES_LIMIT = 50;
export const RESUME_SCHEDULES_LIMIT = 50;
export const RUN_SCHEDULES_LIMIT = 50;
export const DELETE_SCHEDULES_LIMIT = 50;
export const SET_SCHEDULE_TIME_ZONE_LIMIT = 50;
export const SET_SCHEDULE_TIMEOUT_LIMIT = 50;
export const SET_SCHEDULE_ATTEMPTS_LIMIT = 50;
export const SET_SCHEDULE_PRIORITY_LIMIT = 50;
export const SET_SCHEDULE_BACKOFF_LIMIT = 50;
export const SET_SCHEDULE_BACKOFF_TYPE_LIMIT = 50;
export const SET_SCHEDULE_QUEUE_LIMIT = 50;
export const SET_SCHEDULE_CRON_LIMIT = 50;
export const SET_SCHEDULE_PAYLOAD_LIMIT = 50;
export const SET_SCHEDULE_DESCRIPTION_LIMIT = 50;
export const PAUSE_WORKFLOWS_LIMIT = 50;
export const RESUME_WORKFLOWS_LIMIT = 50;
export const CANCEL_WORKFLOW_RUNS_LIMIT = 50;
export const START_WORKFLOW_RUNS_LIMIT = 50;
export const DELETE_WORKFLOWS_LIMIT = 50;
export const PAUSE_QUEUES_LIMIT = 50;
export const RESUME_QUEUES_LIMIT = 50;
export const DELETE_QUEUES_LIMIT = 50;
export const SET_QUEUE_CONCURRENCY_LIMIT = 50;
export const SET_QUEUE_MAX_WAITING_LIMIT = 50;
export const SET_QUEUE_RATE_LIMIT_LIMIT = 50;
export const SET_QUEUE_DESCRIPTION_LIMIT = 50;
export const REMOVE_MEMBERS_LIMIT = 50;
export const SILENCE_ALERT_RULES_LIMIT = 50;
export const UNSILENCE_ALERT_RULES_LIMIT = 50;
export const PAUSE_ALERT_RULES_LIMIT = 50;
export const RESUME_ALERT_RULES_LIMIT = 50;
export const DELETE_ALERT_RULES_LIMIT = 50;
export const SET_ALERT_COOLDOWN_LIMIT = 50;
export const SET_ALERT_THRESHOLD_LIMIT = 50;
export const SET_ALERT_WINDOW_LIMIT = 50;
export const SET_ALERT_SAMPLES_LIMIT = 50;
export const PAUSE_WEBHOOKS_LIMIT = 50;
export const RESUME_WEBHOOKS_LIMIT = 50;
export const TEST_WEBHOOKS_LIMIT = 50;
export const ROTATE_WEBHOOKS_LIMIT = 50;
export const DELETE_WEBHOOKS_LIMIT = 50;
export const SET_WEBHOOK_EVENTS_LIMIT = 50;
export const REVOKE_API_KEYS_LIMIT = 50;
export const EXTEND_API_KEYS_LIMIT = 50;
export const SET_API_KEY_SCOPES_LIMIT = 50;
export const REPLAY_JOBS_LIMIT = 50;
export const REMOVE_JOBS_LIMIT = 50;
export const BILLING_PLANS = ["developer", "scale"] as const;
export type BillingPlan = (typeof BILLING_PLANS)[number];
export const PLAN_JOB_ALLOWANCE: Record<BillingPlan, number> = {
  developer: 2_000,
  scale: 50_000,
};
export const WEBHOOK_MAX_ATTEMPTS = 5;
export const WEBHOOK_TIMEOUT_MS = 5_000;
export const WEBHOOK_QUEUE = "webhooks";
export const SCHEDULE_MISSED_GRACE_MS = 60_000;
export const LOG_RETENTION_SECONDS = 14 * 24 * 60 * 60;
export const DEFAULT_JOB_RETENTION_DAYS = 30;
export const MIN_JOB_RETENTION_DAYS = 1;
export const MAX_JOB_RETENTION_DAYS = 365;
export const JOB_PURGE_BATCH = 200;
export const PERCENTILE_SAMPLE_LIMIT = 5_000;

export const JOB_STATUSES = [
  "waiting",
  "delayed",
  "active",
  "completed",
  "failed",
  "cancelled",
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export const PRIORITY_LABELS = ["high", "medium", "low"] as const;
export type PriorityLabel = (typeof PRIORITY_LABELS)[number];

export const BACKOFF_TYPES = ["exponential", "fixed"] as const;
export type BackoffType = (typeof BACKOFF_TYPES)[number];

export const ENVIRONMENTS = ["development", "production"] as const;
export type ProjectEnvironment = (typeof ENVIRONMENTS)[number];

export const API_SCOPES = [
  "jobs:read",
  "jobs:write",
  "queues:read",
  "queues:write",
  "workers:read",
  "logs:read",
  "analytics:read",
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export const DEFAULT_JOB_SETTINGS = {
  maxAttempts: 3,
  backoffType: "exponential" as BackoffType,
  backoffDelayMs: 5_000,
  timeoutMs: 30_000,
  priority: "medium" as PriorityLabel,
};

export const DEFAULT_QUEUES = [
  {
    name: "emails",
    description: "Transactional and lifecycle email",
    concurrency: 5,
  },
  {
    name: "reports",
    description: "Generated reports and exports",
    concurrency: 2,
  },
  {
    name: "notifications",
    description: "In-app and push notifications",
    concurrency: 10,
  },
] as const;

export const QUEUE_NAME_PATTERN = /^[a-z][a-z0-9-]{1,40}$/;
