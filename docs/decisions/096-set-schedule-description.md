# The oldest schedules can share one description

A description is the note an operator reads beside a schedule name. Changing it keeps the schedule id, the name, the cron, the queue, the handler, the payload, and whether the schedule is paused. The next run stays where it is. When several schedules should carry the same note, editing each row is the wrong tool. `POST /schedules/description` takes that note and a limit from 1 to 50, reads the oldest schedules, and uses the same description change as a single schedule. Each schedule id stays.

A schedule that already has that description is left alone. A paused schedule is included, and it stays paused. A deleted schedule is left alone. A second call returns `updated: 0` once the selected schedules already match. The caller repeats the request when more than 50 schedules remain.
