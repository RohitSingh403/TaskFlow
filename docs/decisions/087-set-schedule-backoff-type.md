# The oldest schedules can share one backoff type

A backoff type chooses whether the wait between tries stays the same or grows. Changing it on one schedule keeps the schedule id, the name, the cron, the time zone, the timeout, the attempt count, the priority, the retry wait, and whether the schedule is paused. The next run stays where it is. A job that already exists keeps the type it was created with. When several schedules should retry the same way, editing each row is the wrong tool. `POST /schedules/backoff-type` takes `exponential` or `fixed` and a limit from 1 to 50, reads the oldest schedules, and uses the same type change as a single schedule. Each schedule id stays.

A schedule that already has that type is left alone. A paused schedule is included, and it stays paused. A deleted schedule is left alone. A second call returns `updated: 0` once those schedules match. The caller repeats the request when more than 50 schedules remain.
