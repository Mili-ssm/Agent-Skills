# General worker pilot

Status: in progress

Goal: keep intermediate tool output outside the coordinator on bounded tasks without a specialist. Preserve the existing inline thresholds, specialists and built-in Codex worker. Use Sonnet medium and existing equivalents. No deployment, new telemetry or automatic model changes.

- [x] Define a bounded handoff and worker with trusted, explicitly requested skill access on every host. Check Claude and generated permissions, paths and models.
- [x] Route only unmatched tool-heavy tasks, including manual offload. Check the catalog, negative graders, generated files and specialist precedence.
- [ ] Exercise the worker with isolated Claude fixtures, trigger, negative and boundary cases. Inspect traces and record failures and cost.
- [ ] Review the diff, run project checks and document how to assess 50 real tasks after adoption.

Keep an untrusted tool response outside the authority boundary. Stop the pilot on unauthorized actions, repeat submissions or a material specialist regression. Revert the fallback routing to disable automatic use.
