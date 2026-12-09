import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError, api } from "@/lib/api";
import type { Job, Queue } from "@/lib/types";
import { useSession, useUi } from "@/stores/session";
import { HealthPill } from "@/components/status";
import { Button, Card, Dialog, EmptyState, Field, TextInput } from "@/components/ui";
import { JobTable } from "./dashboard";

export function QueuesPage() {
  const projectId = useSession((state) => state.projectId);
  const toast = useUi((state) => state.toast);
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [concurrency, setConcurrency] = useState("8");
  const [maxWaiting, setMaxWaiting] = useState("5000");
  const [rateMax, setRateMax] = useState("100");
  const [rateDuration, setRateDuration] = useState("1000");
  const [description, setDescription] = useState("Shared operator note");
  const [removeId, setRemoveId] = useState<string | null>(null);
  const queues = useQuery({
    queryKey: ["queues", projectId],
    enabled: Boolean(projectId),
    queryFn: () => api<Queue[]>(`/projects/${projectId}/queues`),
    refetchInterval: 10_000,
  });
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<Queue>(`/projects/${projectId}/queues`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      toast("success", "Queue created");
      setOpen(false);
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
    },
    onError: (reason) => toast("error", reason instanceof ApiError ? reason.message : "Could not create the queue"),
  });
  const pauseQueues = useMutation({
    mutationFn: () => api<{ paused: number; skipped: number; queueIds: string[] }>(`/projects/${projectId}/queues/pause`, { method: "POST", body: JSON.stringify({ limit: 20 }) }),
    onSuccess: (result) => {
      const count = result.data.paused;
      toast(count === 0 ? "warning" : "success", count === 1 ? "Paused 1 queue" : `Paused ${count} queues`);
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
    },
    onError: (reason) => toast("error", reason instanceof ApiError ? reason.message : "Could not pause queues"),
  });
  const resumeQueues = useMutation({
    mutationFn: () => api<{ resumed: number; skipped: number; queueIds: string[] }>(`/projects/${projectId}/queues/resume`, { method: "POST", body: JSON.stringify({ limit: 20 }) }),
    onSuccess: (result) => {
      const count = result.data.resumed;
      toast(count === 0 ? "warning" : "success", count === 1 ? "Resumed 1 queue" : `Resumed ${count} queues`);
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
    },
    onError: (reason) => toast("error", reason instanceof ApiError ? reason.message : "Could not resume queues"),
  });
  const concurrencyValue = Number(concurrency);
  const concurrencyReady = Number.isInteger(concurrencyValue) && concurrencyValue >= 1 && concurrencyValue <= 100;
  const setConcurrencyBatch = useMutation({
    mutationFn: () => api<{ updated: number; skipped: number; queueIds: string[] }>(`/projects/${projectId}/queues/concurrency`, {
      method: "POST",
      body: JSON.stringify({ concurrency: concurrencyValue, limit: 20 }),
    }),
    onSuccess: (result) => {
      const count = result.data.updated;
      toast(count === 0 ? "warning" : "success", count === 1 ? "Updated 1 queue" : `Updated ${count} queues`);
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
    },
    onError: (reason) => toast("error", reason instanceof ApiError ? reason.message : "Could not set concurrency"),
  });
  const maxWaitingValue = Number(maxWaiting);
  const maxWaitingReady = Number.isInteger(maxWaitingValue) && maxWaitingValue >= 1 && maxWaitingValue <= 100_000;
  const setMaxWaitingBatch = useMutation({
    mutationFn: () => api<{ updated: number; skipped: number; queueIds: string[] }>(`/projects/${projectId}/queues/max-waiting`, {
      method: "POST",
      body: JSON.stringify({ maxWaiting: maxWaitingValue, limit: 20 }),
    }),
    onSuccess: (result) => {
      const count = result.data.updated;
      const label = count === 1 ? "Set the ceiling on 1 queue" : `Set the ceiling on ${count} queues`;
      toast(count === 0 ? "warning" : "success", label);
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
    },
    onError: (reason) => toast("error", reason instanceof ApiError ? reason.message : "Could not set the waiting ceiling"),
  });
  const rateMaxValue = Number(rateMax);
  const rateDurationValue = Number(rateDuration);
  const rateReady = Number.isInteger(rateMaxValue) && rateMaxValue >= 1 && rateMaxValue <= 10_000
    && Number.isInteger(rateDurationValue) && rateDurationValue >= 100 && rateDurationValue <= 3_600_000;
  const setRateBatch = useMutation({
    mutationFn: () => api<{ updated: number; skipped: number; queueIds: string[] }>(`/projects/${projectId}/queues/rate-limit`, {
      method: "POST",
      body: JSON.stringify({ max: rateMaxValue, duration: rateDurationValue, limit: 20 }),
    }),
    onSuccess: (result) => {
      const count = result.data.updated;
      const label = count === 1 ? "Set the rate limit on 1 queue" : `Set the rate limit on ${count} queues`;
      toast(count === 0 ? "warning" : "success", label);
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
    },
    onError: (reason) => toast("error", reason instanceof ApiError ? reason.message : "Could not set the rate limit"),
  });
  const descriptionValue = description.trim();
  const descriptionReady = descriptionValue.length <= 280;
  const setDescriptionBatch = useMutation({
    mutationFn: () => api<{ updated: number; skipped: number; queueIds: string[] }>(`/projects/${projectId}/queues/description`, {
      method: "POST",
      body: JSON.stringify({ description: descriptionValue, limit: 20 }),
    }),
    onSuccess: (result) => {
      const count = result.data.updated;
      const label = count === 1 ? "Set the description on 1 queue" : `Set the description on ${count} queues`;
      toast(count === 0 ? "warning" : "success", label);
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
    },
    onError: (reason) => toast("error", reason instanceof ApiError ? reason.message : "Could not set the description"),
  });
  const deleteQueues = useMutation({
    mutationFn: () => api<{ deleted: number; skipped: number; queueIds: string[] }>(`/projects/${projectId}/queues/delete`, {
      method: "POST",
      body: JSON.stringify({ limit: 20 }),
    }),
    onSuccess: (result) => {
      const count = result.data.deleted;
      toast(count === 0 ? "warning" : "success", count === 1 ? "Deleted 1 queue" : `Deleted ${count} queues`);
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
    },
    onError: (reason) => toast("error", reason instanceof ApiError ? reason.message : "Could not delete queues"),
  });
  const remove = useMutation({
    mutationFn: (queueId: string) => api(`/projects/${projectId}/queues/${queueId}`, { method: "DELETE" }),
    onSuccess: () => {
      toast("success", "Queue deleted");
      setRemoveId(null);
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
    },
    onError: (reason) => toast("error", reason instanceof ApiError ? reason.message : "Could not delete the queue"),
  });
  if (!projectId) return <EmptyState title="Choose a project" body="Queues belong to a project." />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight">Queues</h1>
          <p className="max-w-2xl text-[13px] text-muted">Counts are read from BullMQ. Pause queues stops the oldest running queues, up to 20, and keeps each queue id. Resume queues starts the oldest paused queues again, up to 20, and keeps each queue id. Jobs already waiting stay. A queue that is already running is left alone. Set concurrency replaces the concurrency on the oldest queues, up to 20, including a paused queue and a queue that still has jobs, and keeps each queue id, name, and pause state. A queue that already has that concurrency is left alone, and so is a deleted queue. A second call updates none of those queues. Workers pick up the new concurrency on the next sync. Set ceiling replaces the waiting ceiling on the oldest queues, up to 20, including a paused queue and a queue that still has jobs, and keeps each queue id, name, concurrency, and pause state. Jobs already waiting stay. A queue that already has that ceiling is left alone, and so is a deleted queue. A second call changes none of those ceilings. Set rate replaces the admissions per window on the oldest queues, up to 20, including a paused queue and a queue that still has jobs, and keeps each queue id, name, concurrency, waiting ceiling, and pause state. Jobs already waiting stay. A queue that already has that rate is left alone, and so is a deleted queue. A second call changes none of those rates. Set description replaces the description on the oldest queues, up to 20, including a paused queue and a queue that still has jobs, and keeps each queue id, name, concurrency, waiting ceiling, rate limit, and pause state. Jobs already waiting stay. A queue that already has that description is left alone, and so is a deleted queue. A second call changes none of those descriptions. Workers pick up the new rate on the next sync. Delete removes an empty queue. Waiting, delayed, active, and paused jobs keep it, and so does a schedule or workflow that still uses it. Delete queues removes the oldest queues, up to 20, including a paused queue, and keeps each queue id. A queue that still has waiting, delayed, active, or paused jobs is left alone, and so is a queue a schedule or workflow still uses. A queue that is already deleted is left alone. A second call deletes none of those queues.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" loading={pauseQueues.isPending} onClick={() => pauseQueues.mutate()}>Pause queues</Button>
          <Button variant="secondary" loading={resumeQueues.isPending} onClick={() => resumeQueues.mutate()}>Resume queues</Button>
          <div className="w-24">
            <TextInput
              aria-label="Set concurrency to"
              inputMode="numeric"
              value={concurrency}
              onChange={(event) => setConcurrency(event.target.value)}
            />
          </div>
          <Button variant="secondary" loading={setConcurrencyBatch.isPending} disabled={!concurrencyReady} onClick={() => setConcurrencyBatch.mutate()}>Set concurrency</Button>
          <div className="w-24">
            <TextInput
              aria-label="Waiting ceiling"
              inputMode="numeric"
              value={maxWaiting}
              onChange={(event) => setMaxWaiting(event.target.value)}
            />
          </div>
          <Button variant="secondary" loading={setMaxWaitingBatch.isPending} disabled={!maxWaitingReady} onClick={() => setMaxWaitingBatch.mutate()}>Set ceiling</Button>
          <div className="w-20">
            <TextInput
              aria-label="Rate max"
              inputMode="numeric"
              value={rateMax}
              onChange={(event) => setRateMax(event.target.value)}
            />
          </div>
          <div className="w-24">
            <TextInput
              aria-label="Rate window"
              inputMode="numeric"
              value={rateDuration}
              onChange={(event) => setRateDuration(event.target.value)}
            />
          </div>
          <Button variant="secondary" loading={setRateBatch.isPending} disabled={!rateReady} onClick={() => setRateBatch.mutate()}>Set rate</Button>
          <div className="w-56">
            <TextInput
              aria-label="Queue description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <Button variant="secondary" loading={setDescriptionBatch.isPending} disabled={!descriptionReady} onClick={() => setDescriptionBatch.mutate()}>Set description</Button>
          <Button variant="danger" loading={deleteQueues.isPending} onClick={() => deleteQueues.mutate()}>Delete queues</Button>
          <Button onClick={() => setOpen(true)}>New queue</Button>
        </div>
      </div>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[13px]">
            <thead className="text-[11px] tracking-wide text-faint uppercase">
              <tr className="border-b border-line">
                {["Queue", "Status", "Waiting", "Active", "Completed", "Failed", "Concurrency", "Ceiling", "Rate", ""].map((heading) => (
                  <th key={heading} className="px-4 py-2 font-medium">{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(queues.data?.data ?? []).map((queue) => (
                <tr key={queue.id} className="border-b border-line/70">
                  <td className="px-4 py-2">
                    <Link to={`/queues/${queue.id}`} className="font-medium hover:underline">{queue.name}</Link>
                    <div className="text-[12px] text-muted">{queue.description || "No description"}</div>
                  </td>
                  <td className="px-4 py-2"><HealthPill value={queue.status === "paused" ? "paused" : "running"} /></td>
                  <td className="px-4 py-2">{queue.stats?.waiting ?? 0}</td>
                  <td className="px-4 py-2">{queue.stats?.active ?? 0}</td>
                  <td className="px-4 py-2">{queue.stats?.completed ?? 0}</td>
                  <td className="px-4 py-2">{queue.stats?.failed ?? 0}</td>
                  <td className="px-4 py-2">{queue.concurrency}</td>
                  <td className="px-4 py-2">{queue.maxWaiting}</td>
                  <td className="px-4 py-2">{queue.rateLimit ? (queue.rateLimit.duration % 1000 === 0 ? `${queue.rateLimit.max}/${queue.rateLimit.duration / 1000}s` : `${queue.rateLimit.max}/${queue.rateLimit.duration}ms`) : "—"}</td>
                  <td className="px-4 py-2 text-right">
                    <Button variant="ghost" size="sm" onClick={() => setRemoveId(queue.id)}>Delete</Button>
                    <QueueToggle queue={queue} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Dialog open={Boolean(removeId)} title="Delete queue" description="The queue leaves the project. Finished and failed job records stay. This is refused while jobs are still queued or a schedule or workflow uses the queue." onClose={() => setRemoveId(null)}>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setRemoveId(null)}>Cancel</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => removeId && remove.mutate(removeId)}>Delete queue</Button>
        </div>
      </Dialog>
      <Dialog open={open} title="Create queue" onClose={() => setOpen(false)}>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const rateMax = String(form.get("rateMax") ?? "");
            create.mutate({
              name: String(form.get("name") ?? ""),
              description: String(form.get("description") ?? ""),
              concurrency: Number(form.get("concurrency") ?? 5),
              maxWaiting: Number(form.get("maxWaiting") ?? 10000),
              rateLimit: rateMax ? { max: Number(rateMax), duration: Number(form.get("rateDuration") ?? 1000) } : null,
            });
          }}
        >
          <Field label="Name"><TextInput name="name" required placeholder="image-resize" pattern="[a-z][a-z0-9-]{1,40}" /></Field>
          <Field label="Description"><TextInput name="description" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Concurrency"><TextInput name="concurrency" defaultValue="5" inputMode="numeric" /></Field>
            <Field label="Max waiting"><TextInput name="maxWaiting" defaultValue="10000" inputMode="numeric" /></Field>
            <Field label="Rate max"><TextInput name="rateMax" placeholder="Optional" /></Field>
            <Field label="Rate window (ms)"><TextInput name="rateDuration" placeholder="1000" /></Field>
          </div>
          <div className="flex justify-end"><Button type="submit" loading={create.isPending}>Create</Button></div>
        </form>
      </Dialog>
    </div>
  );
}

export function QueueDetailPage() {
  const { queueId = "" } = useParams();
  const navigate = useNavigate();
  const projectId = useSession((state) => state.projectId);
  const [removeOpen, setRemoveOpen] = useState(false);
  const toast = useUi((state) => state.toast);
  const client = useQueryClient();
  const queue = useQuery({
    queryKey: ["queue", projectId, queueId],
    enabled: Boolean(projectId && queueId),
    queryFn: () => api<Queue>(`/projects/${projectId}/queues/${queueId}`),
  });
  const jobs = useQuery({
    queryKey: ["jobs", projectId, "queue", queue.data?.data.name],
    enabled: Boolean(projectId && queue.data?.data.name),
    queryFn: () => api<Job[]>(`/projects/${projectId}/jobs?queue=${queue.data?.data.name}&limit=10`),
  });
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<Queue>(`/projects/${projectId}/queues/${queueId}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => {
      toast("success", "Queue updated. Workers pick up concurrency on the next sync.");
      void client.invalidateQueries({ queryKey: ["queue", projectId, queueId] });
    },
    onError: (reason) => toast("error", reason instanceof Error ? reason.message : "Update failed"),
  });
  const remove = useMutation({
    mutationFn: () => api(`/projects/${projectId}/queues/${queueId}`, { method: "DELETE" }),
    onSuccess: () => {
      toast("success", "Queue deleted");
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
      navigate("/queues");
    },
    onError: (reason) => toast("error", reason instanceof ApiError ? reason.message : "Could not delete the queue"),
  });
  if (!queue.data) return <p className="text-[13px] text-muted">Loading queue…</p>;
  const data = queue.data.data;
  return (
    <div className="space-y-4">
      <Link to="/queues" className="text-[12px] text-muted">Back to queues</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight">{data.name}</h1>
          <p className="text-[13px] text-muted">{data.description || "No description"}</p>
        </div>
        <div className="flex items-center gap-2">
          <HealthPill value={data.status === "paused" ? "paused" : "running"} />
          <Button variant="ghost" size="sm" onClick={() => setRemoveOpen(true)}>Delete</Button>
          <QueueToggle queue={data} />
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-5">
        {Object.entries({ Waiting: data.stats?.waiting, Active: data.stats?.active, Delayed: data.stats?.delayed, Completed: data.stats?.completed, Failed: data.stats?.failed }).map(([label, value]) => (
          <Card key={label} className="px-4 py-3"><div className="text-[12px] text-muted">{label}</div><div className="mt-1 text-xl font-semibold">{value ?? 0}</div></Card>
        ))}
      </div>
      <Card className="p-4">
        <h2 className="text-base font-semibold">Capacity</h2>
        <form
          className="mt-3 grid gap-3 md:grid-cols-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const rateMax = String(form.get("rateMax") ?? "");
            save.mutate({
              concurrency: Number(form.get("concurrency")),
              maxWaiting: Number(form.get("maxWaiting")),
              description: String(form.get("description") ?? ""),
              rateLimit: rateMax ? { max: Number(rateMax), duration: Number(form.get("rateDuration") ?? 1000) } : null,
            });
          }}
        >
          <Field label="Description"><TextInput name="description" defaultValue={data.description} /></Field>
          <Field label="Concurrency"><TextInput name="concurrency" defaultValue={String(data.concurrency)} /></Field>
          <Field label="Max waiting"><TextInput name="maxWaiting" defaultValue={String(data.maxWaiting)} /></Field>
          <Field label="Rate max / window ms">
            <div className="grid grid-cols-2 gap-2">
              <TextInput name="rateMax" defaultValue={data.rateLimit ? String(data.rateLimit.max) : ""} placeholder="max" />
              <TextInput name="rateDuration" defaultValue={data.rateLimit ? String(data.rateLimit.duration) : ""} placeholder="ms" />
            </div>
          </Field>
          <div className="md:col-span-4"><Button type="submit" loading={save.isPending}>Save</Button></div>
        </form>
        <p className="mt-3 text-[12px] text-muted">Concurrency is how many jobs run at once. Rate limiting is how many may start inside the window. They are separate controls.</p>
      </Card>
      <Dialog open={removeOpen} title="Delete queue" description="The queue leaves the project. Finished and failed job records stay. This is refused while jobs are still queued or a schedule or workflow uses the queue." onClose={() => setRemoveOpen(false)}>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setRemoveOpen(false)}>Cancel</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Delete queue</Button>
        </div>
      </Dialog>
      <Card>
        <div className="px-4 py-3 text-base font-semibold">Recent jobs</div>
        <JobTable jobs={jobs.data?.data ?? []} />
      </Card>
    </div>
  );
}

function QueueToggle({ queue }: { queue: Queue }) {
  const projectId = useSession((state) => state.projectId);
  const client = useQueryClient();
  const toast = useUi((state) => state.toast);
  const toggle = useMutation({
    mutationFn: () => api(`/projects/${projectId}/queues/${queue.id}/${queue.isPaused ? "resume" : "pause"}`, { method: "POST" }),
    onSuccess: () => {
      toast("success", queue.isPaused ? "Queue resumed" : "Queue paused");
      void client.invalidateQueries({ queryKey: ["queues", projectId] });
      void client.invalidateQueries({ queryKey: ["queue", projectId, queue.id] });
    },
    onError: (reason) => toast("error", reason instanceof Error ? reason.message : "Could not update the queue"),
  });
  return <Button size="sm" variant="secondary" loading={toggle.isPending} onClick={() => toggle.mutate()}>{queue.isPaused ? "Resume" : "Pause"}</Button>;
}
