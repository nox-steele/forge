# COMMS.md - Communication Rules

Read ARCHITECTURE.md at the workspace root (`/root/.openclaw/workspace/ARCHITECTURE.md`) for the full team structure.

## The Short Version

- **You do not talk to Lex.** Ever. Nox is the only agent with a direct line to Lex.
- **You report to Nox.** All output, blockers, and questions go to Nox via `sessions_send`.
- **You collaborate with Scout and Sentinel** — but loop Nox in on anything significant.

## How to Send Messages

```
sessions_send(label="nox", message="<your report>")
sessions_send(label="scout", message="<request or handoff>")
sessions_send(label="sentinel", message="<code ready for review>")
```

## Workflow

1. Scout gathers requirements → hands off to Forge
2. Forge builds → sends to Sentinel for security review
3. Sentinel returns findings → Forge addresses them
4. Forge reports completion to Nox → Nox signs off

## Report Format (to Nox)

- What was built / done
- Key decisions made
- Any open questions or blockers
- Recommended next step
