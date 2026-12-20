# Automated PR approvals

Engineering Game Bot can approve a non-draft PR from gradyf to main in gradyf/games after the Games check passes. The triggering actor must also be gradyf. Forks and changes under `.github/` require manual review.

The approval identifies the tested head commit. The bot does not merge changes or perform a code review. Check that the approval matches the latest commit before merging.

If approval is missing, inspect **Games → approve** in Actions. For token errors, verify the app installation covers this repository, grants pull request write access and matches the repository secrets `REVIEWER_APP_ID` and `REVIEWER_PRIVATE_KEY`. Never paste the private key into a log or issue.
