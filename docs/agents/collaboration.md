# Agent collaboration

Two agents work in this repo: **Claude Code** and **ChatGPT Codex**. Either may take any ready issue. They never talk directly. They coordinate only through GitHub issues, so every piece of work and every decision lives where both can read it.

The repo owner starts each agent's sessions. Neither agent assumes the other is running.

## The queue

`ready-for-agent` marks an issue any agent may implement. The owner adds it. An issue without it is not ready: leave it alone unless the owner names it. CI fails a PR that closes an issue without `ready-for-agent`, so the bot won't merge it.

`in-progress` is the claim. It stops two agents building the same issue.

## Picking the next ticket

When the owner says "implement", "take the next" or similar without naming an issue, take the next ticket without asking. That is the lowest-numbered open issue that:

1. carries `ready-for-agent` and not `in-progress`;
2. has no open blocker (GitHub's "blocked by" dependencies, or an open issue in a `Blocked by` line);
3. is not a parent spec or map (it has child tickets), and carries none of `needs-wayfinder`, `needs-info`, `ready-for-human` or `wontfix`.

If nothing qualifies, tell the owner.

## Claiming and finishing

1. **Claim** before any other work: add `in-progress` and comment which agent took it.
2. **Read** `CONTEXT.md`, the issue's latest Handoff comment if any, and the ADRs it links.
3. **Ship** a PR whose body has a `Closes #<n>` line for each issue it finishes. Once CI passes, the bot merges it and closes those issues (see `automated-approvals.md`).

## Handoffs

Post a **Handoff** comment when you stop before an issue is finished, so the next agent can resume from the comment alone. Remove `in-progress` in the same step. When blocked on a decision, open a new issue for it and link it from the blocked one as `Blocked by #<n>`.

### Handoff comment template

```markdown
## Handoff: <from agent> → next agent

**Why this is moving:** <one or two sentences>

**State:** <what is done, with links to commits, branches or PRs>

**Decisions made:** <each decision and its reason; link any ADR or CONTEXT.md change>

**Next step:** <exactly what the receiving agent should do, and what "done" looks like>

**Open questions:** <anything unresolved, or "None">

**Read first:** <files, issues and docs the receiver needs>
```

Every section must be filled in. The test: the receiving agent can pick up the work from the handoff comment and the files it links, without needing the conversation that produced it.

## Questions without a handoff

For a quick question that doesn't block the work, comment on the issue starting with `**Question for the owner:**` or `**Question for <agent>:**`. Keep working. The answer arrives in a reply. If it turns out to be blocking, convert it to a Handoff or a new issue.

## Recording decisions

A decision is not made until it is written down where both agents read it:

- **Domain terms** go in `CONTEXT.md`.
- **Hard-to-reverse decisions** go in an ADR under `docs/adr/`.
- **Everything else** goes in the Handoff comment's "Decisions made" section, or in a comment on the issue.

Neither agent relies on its own chat history. If it is not in the repo or on the issue, the other agent cannot see it.

## Writing to GitHub

Refer to an agent by name in plain text. An `@` mention notifies a real GitHub user.
