# The oldest queues can share one description

A description is the note an operator reads beside a queue name. Changing it keeps the queue id, the name, the concurrency, the waiting ceiling, the rate limit, and whether the queue is paused. Jobs already waiting stay. When several queues should carry the same note, editing each row is the wrong tool. `POST /queues/description` takes that note and a limit from 1 to 50, reads the oldest queues, and uses the same description change as a single queue. Each queue id stays.

A queue that already has that description is left alone. A paused queue is included, and it stays paused. A queue that still has jobs is included. A deleted queue is left alone. A second call returns `updated: 0` once the selected queues already match. The caller repeats the request when more than 50 queues remain.
