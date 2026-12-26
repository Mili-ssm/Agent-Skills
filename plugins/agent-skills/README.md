# Plugin agent-skills

Specialist skills and agents for Claude Code (architecture, QA, UX/UI, documentation, requirements, security, performance, prompt engineering) and cheap workers that read, search, run checks, implement and review outside the main conversation.

- **Complements** [Superpowers](https://github.com/obra/superpowers), which supplies the methods and the plan loop, and Playwright, which supplies the browser. Both are installed apart; the skills and agents that name them need them.
- **At session start** a hook prints a table of which work to hand to which worker. Turn it off with the `offload_policy` option.
- **Catalog, recommended prompt and updates**: the [repository README](https://github.com/Mili-ssm/Agent-Skills#readme) (repository `Mili-ssm/Agent-Skills`, marketplace `mili-ssm`; ADR 0062).
- **Privacy**: [what it reads, stores and sends](https://github.com/Mili-ssm/Agent-Skills/blob/main/PRIVACY.md).

## Install

```bash
claude plugin install agent-skills --marketplace Mili-ssm/Agent-Skills
```
