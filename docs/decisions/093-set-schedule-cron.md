# The oldest schedules can share one cron

A cron is the pattern that decides when a schedule creates the next job. Changing it keeps the schedule id, the name, the queue, the handler, the payload, and whether the schedule is paused. The next run is calculated again from the new pattern and the schedule's time zone. When several schedules should tick on the same pattern, editing each row is the wrong tool. `POST /schedules/cron` takes that pattern and a limit from 1 to 50, reads the oldest schedules, and uses the same cron change as a single schedule. Each schedule id stays.

A schedule that already uses that cron is left alone. A paused schedule is included, and it stays paused. A deleted schedule is left alone. A pattern the scheduler cannot read is refused before any schedule changes. A second call returns `updated: 0` once the selected schedules already match. The caller repeats the request when more than 50 schedules remain.
