# The oldest schedules can share one timeout

A timeout is how long one occurrence may run before the worker stops it. Changing it on one schedule keeps the schedule id, the name, the cron, the time zone, and whether the schedule is paused. The next run stays where it is. A job that already exists keeps the timeout it was created with. When several schedules should stop at the same length, editing each row is the wrong tool. `POST /schedules/timeout` takes a timeout from 1 second to 15 minutes and a limit from 1 to 50, reads the oldest schedules, and uses the same timeout change as a single schedule. Each schedule id stays.

A schedule that already has that timeout is left alone. A paused schedule is included, and it stays paused. A deleted schedule is left alone. A second call returns `updated: 0` once those schedules match. The caller repeats the request when more than 50 schedules remain.
