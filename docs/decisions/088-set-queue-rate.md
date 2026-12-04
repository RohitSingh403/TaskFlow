# The oldest queues can share one rate limit

A rate limit is how many jobs may start in a window. Changing it on one queue keeps the queue id, the name, the concurrency, the waiting ceiling, and whether the queue is paused. Jobs already waiting stay. Workers pick up the new rate on the next sync. When several queues should admit work at the same pace, editing each row is the wrong tool. `POST /queues/rate-limit` takes a max, a duration in milliseconds, and a limit from 1 to 50, reads the oldest queues, and uses the same rate change as a single queue. Each queue id stays.

A queue that already has that max and that duration is left alone. A paused queue is included, and it stays paused. A queue that still has jobs is included. A deleted queue is left alone. A second call returns `updated: 0` once those queues match. The caller repeats the request when more than 50 queues remain.
