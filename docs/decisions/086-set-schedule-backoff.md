# The oldest schedules can share one retry wait

A retry wait is how long the worker pauses before it tries an occurrence again. Changing it on one schedule keeps the schedule id, the name, the cron, the time zone, the timeout, the attempt count, the priority, the backoff type, and whether the schedule is paused. The next run stays where it is. A job that already exists keeps the wait it was created with. When several schedules should wait the same length between tries, editing each row is the wrong tool. `POST /schedules/backoff` takes a wait from 0 to 24 hours and a limit from 1 to 50, reads the oldest schedules, and uses the same wait change as a single schedule. Each schedule id stays.

A schedule that already has that wait is left alone. A paused schedule is included, and it stays paused. A deleted schedule is left alone. A second call returns `updated: 0` once those schedules match. The caller repeats the request when more than 50 schedules remain.
