# Automated PR approval and merge

After the Games `check`, `aom` and `issues` jobs pass, Engineering Game Bot approves and squash-merges a non-draft PR from gradyf to main in gradyf/games, then closes each issue named in a `Closes #<n>` line. The triggering actor must also be gradyf. The bot merges only the commit CI tested. If the branch has moved on, the newer push's own run handles it.

PRs from forks, and PRs that change anything under `.github/`, get no approval or merge. The repo owner reviews and merges those by hand, so an agent can't widen the bot's powers through a PR the bot itself would merge.

The bot runs no code review. The `issues` job fails when a `Closes #<n>` issue lacks `ready-for-agent`, and it re-runs when the PR body is edited.

## Owner setup

- **App permissions:** the Engineering Game Bot app needs **Pull requests: write** and **Contents: write** on this repository. Accept the new permission request after changing them in the app's settings.
- **Default branch:** `main`, which the github-pages environment must also allow.
- **Ruleset on `main`:** require the `check`, `aom` and `issues` status checks, so a hand merge can't land a red PR.
- **Optional:** turn on "Automatically delete head branches" (Settings → General).

## Troubleshooting

If a PR isn't merged, open **Games → approve-and-merge** in Actions.

- **The token step fails:** check that the app installation covers this repository and grants the permissions above, and that the repository secrets `REVIEWER_APP_ID` and `REVIEWER_PRIVATE_KEY` match the app.
- **`issues` fails:** label each closed issue `ready-for-agent`, or remove its `Closes` line, then edit the PR body to re-run the check.
- **The merge step fails:** look for a merge conflict, or a branch rule the bot can't satisfy, such as a required human review.

Never paste the private key into a log or issue.
