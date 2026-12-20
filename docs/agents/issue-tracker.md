# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues.

## Conventions

Use `gh api` (REST) for every call. It works for both agents. Claude's cloud sessions refuse `gh issue`, `gh pr` and other GraphQL-backed commands. `R=repos/gradyf/games` below.

- **The queue, oldest first:** `gh api "$R/issues?state=open&labels=ready-for-agent&sort=created&direction=asc&per_page=100" --jq '.[] | select(.pull_request | not) | "#\(.number) [\([.labels[].name] | join(","))] \(.title)"'`
- **Read an issue:** `gh api $R/issues/<n> --jq '.title, .body'`, then comments with `gh api "$R/issues/<n>/comments?per_page=100" --jq '.[].body'`
- **Open blockers:** `gh api $R/issues/<n> --jq .issue_dependencies_summary.blocked_by`. Also check any `Blocked by` line in the body.
- **Create:** `gh api $R/issues -f title="..." -F body=@body.md`. Write multi-line bodies to a file first.
- **Comment:** `gh api $R/issues/<n>/comments -F body=@comment.md`
- **Labels:** `gh api $R/issues/<n>/labels -f "labels[]=in-progress"` to add, `gh api -X DELETE $R/issues/<n>/labels/in-progress` to remove.
- **Close:** comment first, then `gh api -X PATCH $R/issues/<n> -f state=closed -f state_reason=completed`.
- **Open a PR:** `gh api $R/pulls -f title="..." -f head=<branch> -f base=main -F body=@pr.md`
- **PR checks:** `gh api $R/commits/<sha>/check-runs --jq '.check_runs[] | "\(.name) \(.conclusion)"'`

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh api` pull endpoints:

- **Read a PR**: `gh api $R/pulls/<n>`, comments via `gh api $R/issues/<n>/comments`, diff via `gh api $R/pulls/<n> -H "Accept: application/vnd.github.diff"`.
- **List external PRs for triage**: `gh api "$R/pulls?state=open&per_page=100"` then keep only `authorAssociation` of `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, or `NONE` (drop `OWNER`/`MEMBER`/`COLLABORATOR`).
- **Comment / label / close**: the issue endpoints above work on PRs too. Close one with `gh api -X PATCH $R/pulls/<n> -f state=closed`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: `gh api $R/issues/42` answers for both, and carries a `pull_request` key when it is a PR.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read the issue and its comments as above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh api $R/issues -f title="..." -F body=@map.md -f "labels[]=wayfinder:map"`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (`gh api` on the sub-issues endpoint). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket carries `in-progress`.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only, the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (the open issues, scoped to the map's sub-issues / task list), drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or `in-progress`; first in map order wins.
- **Claim**: add `in-progress`, the session's first write. Both agents act as the same GitHub user, so an assignee can't tell them apart.
- **Resolve**: comment the answer, then close the issue, then append a context pointer (gist + link) to the map's Decisions-so-far.
