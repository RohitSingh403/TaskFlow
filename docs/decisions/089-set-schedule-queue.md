# The oldest schedules can share one queue

A schedule names the queue that receives each occurrence. Changing that queue keeps the schedule id, the name, the cron, the handler, the payload, the time zone, the timeout, the attempt count, the priority, the retry wait, the backoff type, and whether the schedule is paused. The next run stays where it is. A job that already exists stays on the queue it was created with. When several schedules should land on the same queue, editing each row is the wrong tool. `POST /schedules/queue` takes a queue name and a limit from 1 to 50, reads the oldest schedules, and uses the same queue change as a single schedule. Each schedule id stays.

The queue must already exist. A schedule that already uses that queue is left alone. A paused schedule is included, and it stays paused. A deleted schedule is left alone. A second call returns `updated: 0` once those schedules match. The caller repeats the request when more than 50 schedules remain.
