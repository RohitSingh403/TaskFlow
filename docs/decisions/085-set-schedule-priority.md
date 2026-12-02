# The oldest schedules can share one priority

A priority is how soon a new occurrence is taken from its queue. Changing it on one schedule keeps the schedule id, the name, the cron, the time zone, the timeout, the attempt count, and whether the schedule is paused. The next run stays where it is. A job that already exists keeps the priority it was created with. When several schedules should enter the queue at the same priority, editing each row is the wrong tool. `POST /schedules/priority` takes `high`, `medium`, or `low` and a limit from 1 to 50, reads the oldest schedules, and uses the same priority change as a single schedule. Each schedule id stays.

A schedule that already has that priority is left alone. A paused schedule is included, and it stays paused. A deleted schedule is left alone. A second call returns `updated: 0` once those schedules match. The caller repeats the request when more than 50 schedules remain.
