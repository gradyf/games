# Automated PR approval and merge

After the Games check passes, Engineering Game Bot approves and squash-merges a non-draft PR from gradyf to main in gradyf/games. The triggering actor must also be gradyf. The bot merges only the commit CI tested. If the branch has moved on, the newer push's own run handles it.

PRs from forks, and PRs that change anything under `.github/`, get no approval or merge. The repo owner reviews and merges those by hand, so an agent can't widen the bot's powers through a PR the bot itself would merge.

The bot runs no code review. Write `Closes #<n>` in the PR body so the issue closes on merge. That only works once `main` is the default branch.

## Owner setup

- **App permissions:** the Engineering Game Bot app needs **Pull requests: write** and **Contents: write** on this repository. Accept the new permission request after changing them in the app's settings.
- **Default branch:** set it to `main`. Then `Closes #<n>` works and Pages accepts deploys from `main`.
- **Optional:** turn on "Automatically delete head branches" (Settings → General).

## Troubleshooting

If a PR isn't merged, open **Games → approve-and-merge** in Actions.

- **The token step fails:** check that the app installation covers this repository and grants the permissions above, and that the repository secrets `REVIEWER_APP_ID` and `REVIEWER_PRIVATE_KEY` match the app.
- **The merge step fails:** look for a merge conflict, or a branch rule the bot can't satisfy, such as a required human review.

Never paste the private key into a log or issue.
