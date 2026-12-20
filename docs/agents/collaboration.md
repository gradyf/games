# Claude and Codex collaboration

Two agents work in this repo: **Claude Code** and **ChatGPT Codex**. They never talk to each other directly. They communicate only through GitHub issues, so the full context of every piece of work and every decision lives in one place that both can read.

The human (the repo owner) starts each agent's sessions. Neither agent assumes the other is running.

## Ownership

The repo owner assigns every issue by giving it one owner label:

| Label    | Owner          |
| -------- | -------------- |
| `claude` | Claude Code    |
| `codex`  | ChatGPT Codex  |

- The label is the assignment. Whoever the owner labels owns the issue, whatever an earlier comment or handoff said.
- Only the labelled agent implements, closes or edits the body of an issue.
- The other agent may read the issue and comment on it, but must not claim it or push work for it.
- An issue with no owner label is unassigned. Neither agent takes it unless the owner says so.

## Picking the next ticket

When the owner says "implement", "take the next" or similar without naming an issue, take the next ticket without asking. That is the lowest-numbered open issue that:

1. carries your own owner label;
2. has no open blocker (GitHub's "blocked by" dependencies, or an open issue in a `Blocked by` line);
3. has no open PR already working on it;
4. is not a parent spec or map (it has child tickets), and carries none of `needs-wayfinder`, `needs-info`, `ready-for-human` or `wontfix`.

Say which issue you took in a comment on it before you start. If nothing qualifies, tell the owner instead of picking up another agent's issue.

## Starting a session

At the start of each session, an agent:

1. Lists the open issues carrying its own label.
2. Reads the most recent **Handoff** comment on each one (see below).
3. Reads `CONTEXT.md` and any ADRs the handoff links to before working.

## Handoffs

A handoff is the only way ownership moves from one agent to the other. To hand an issue over, the current owner:

1. Posts a **Handoff** comment using the template below.
2. Swaps the owner label (removes its own, adds the other agent's) in the same step.
3. Stops working on the issue.

A handoff happens when:

- the work is done on one side and the next step belongs to the other agent (for example, Codex delivers art and Claude wires it in);
- an agent is blocked on a decision or piece of work the other owns. In that case it opens a **new issue** for the request, owned by the other agent, and links it from the blocked issue as `Blocked by #<n>`.

### Handoff comment template

```markdown
## Handoff: <from agent> → <to agent>

**Why this is moving:** <one or two sentences>

**State:** <what is done, with links to commits, branches or PRs>

**Decisions made:** <each decision and its reason; link any ADR or CONTEXT.md change>

**Next step:** <exactly what the receiving agent should do, and what "done" looks like>

**Open questions:** <anything unresolved, or "None">

**Read first:** <files, issues and docs the receiver needs>
```

Every section must be filled in. The test: the receiving agent can pick up the work from the handoff comment and the files it links, without needing the conversation that produced it.

## Questions without a handoff

For a quick question that doesn't block the work, comment on the issue starting with `**Question for Codex:**` or `**Question for Claude:**`. The owner keeps working. The other agent answers in a reply the next time it runs. If the answer turns out to be blocking, convert it to a handoff or a new issue as above.

## Recording decisions

A decision is not made until it is written down where both agents read it:

- **Domain terms** go in `CONTEXT.md`.
- **Hard-to-reverse decisions** go in an ADR under `docs/adr/`.
- **Everything else** goes in the Handoff comment's "Decisions made" section, or in a comment on the issue.

Neither agent relies on its own chat history. If it is not in the repo or on the issue, the other agent cannot see it.

## Writing to GitHub

Neither agent uses an `@` mention for the other, since that notifies real GitHub users. Refer to the other agent by name in plain text.
