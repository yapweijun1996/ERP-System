# Current work

Snapshot checked 2026-12-23. The latest completed mainline slice is the active
Company Home dashboard and its Demo cash opening balances (EPIC-073, TASK-305–309).
The open release focus is production verification and ERP hardening, including
release identity, Receipt Pack, tax, Vision and Platform tenant administration.
The bounded Receipt Assistant pilot and HR organization rollout also have open
acceptance gates. Search their task IDs and acceptance in the registry before
resuming work.

[**tasks/tasks.jsonl**](tasks/tasks.jsonl) is the only executable backlog. Use the
task workflow in [AGENTS.md](AGENTS.md#task-workflow-mandatory). The registry
currently repeats TASK-305 through TASK-309 as both `in_progress` and `done`.
The December source and [dashboard evidence](docs/evidence/PASS12-HOME-DASHBOARD.md)
record the completed slice. The embedded validator in [GOAL.md](GOAL.md#reproduce-the-count)
rejects these duplicate IDs. Whole-registry counts and automatic selection need
registry maintenance before they can be relied on. Each current `todo` has at
least one unmet dependency.

| Other file | Role |
| --- | --- |
| [docs/TASK.md](docs/TASK.md) | Historical September task index and status snapshot |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phase intent and historical execution sequence. Its status and counts are dated |
| [docs/EPICS.md](docs/EPICS.md) | Epic scope and acceptance. Find the heading by epic ID |
| [GOAL.md](GOAL.md) | AI Native programme criteria and dated acceptance, with its count validator |
| [PROGRESS.md](PROGRESS.md) and [docs/PROGRESS.md](docs/PROGRESS.md) | Historical project log and focused September Demo tracker |
