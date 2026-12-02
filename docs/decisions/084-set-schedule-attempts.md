# The oldest schedules can share one attempt count

An attempt count is how many times one occurrence may run before it is left failed. Changing it on one schedule keeps the schedule id, the name, the cron, the time zone, the timeout, and whether the schedule is paused. The next run stays where it is. A job that already exists keeps the count it was created with. When several schedules should retry the same number of times, editing each row is the wrong tool. `POST /schedules/attempts` takes a count from 1 to 10 and a limit from 1 to 50, reads the oldest schedules, and uses the same count change as a single schedule. Each schedule id stays.

A schedule that already has that count is left alone. A paused schedule is included, and it stays paused. A deleted schedule is left alone. A second call returns `updated: 0` once those schedules match. The caller repeats the request when more than 50 schedules remain.
