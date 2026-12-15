---
name: fix-ci
description: "Investigate a failing GitHub CI run and propose a fix. Use for @fix-ci, failing checks, or failing Dependabot PRs."
disable-model-invocation: true
---

# Fix CI

Investigate the failing workflow run and report a fix. Do not edit the repo, create a branch, commit, push, rerun a workflow, or comment on a PR. The report is the deliverable.

## Find the failing run

Use the run URL, PR number, branch, or workflow the user supplied. If the user supplied none, use the current branch. If the current branch has no failed run, list recent failures across the repo.

- Failed runs on the branch: `gh run list --branch "$(git branch --show-current)" --status failure --limit 5`
- Recent failures in the repo: `gh run list --status failure --limit 10`
- Checks on a PR: `gh pr checks <number>`
- Failed step logs: `gh run view <run-id> --log-failed`
- One job's logs when the run log is missing or truncated: `gh run view <run-id> --json jobs`, then `gh run view --job <job-id> --log-failed`

Record the run URL, workflow, job, failing step, commit SHA, and the exact error line. The last lines of a step log are often the runner wrapper (`Process completed with exit code 1`). Find the error above them.

## Classify the failure

Try these causes in order and stop at the first one the log supports.

### Package or tool update

Start here. A package or tool update is the most common cause: a failing Dependabot bump, a stale dependency, a pinned workflow action, a Docker base image or system package behind a CVE fix, or a toolchain version mismatch between the repo and the workflow.

Read the manifest and the failing step before you pick a command. Match the repo's ecosystem:

- .NET: read the `*.csproj` files, `Directory.Packages.props`, and `packages.lock.json`. List outdated packages with `dotnet list package --outdated --include-transitive`. Bump the version in the project or central package file, then run `dotnet restore`, or use `dotnet add <project> package <name> --version <version>`.
- Rust: read `Cargo.toml` and `Cargo.lock`. Preview available updates with `cargo update --dry-run`. Bump a single crate with `cargo update -p <crate> --precise <version>`, or edit `Cargo.toml`, then run `cargo update` or `cargo check`.
- Other ecosystems: use the manifest and lockfile the repo has, such as `go.mod` and `go.sum` with `go get <module>@<version>` and `go mod tidy`.
- Advisory gates: read the advisory id and the patched version. Update the offending package, or run the repo's vulnerability command, such as `dotnet list package --vulnerable --include-transitive` or `cargo audit`.
- Toolchain version: compare the version pinned in the workflow with the repo file, such as `actions/setup-dotnet` with `global.json`, `dtolnay/rust-toolchain` or `actions-rust-lang/setup-rust-toolchain` with `rust-toolchain.toml`, or `actions/setup-go` with `go.mod`.
- Workflow actions: compare each `uses: owner/action@<ref>` with the latest release: `gh api repos/<owner>/<action>/releases/latest`. Match the pin style the workflow already uses, either a full SHA with a `# vX.Y.Z` comment or a version tag.
- Docker and CVE gates: read the failing scanner step, the base image tag, the system package install lines in the `Dockerfile`, and the exception file such as `.trivyignore`. Check whether the base tag now carries the fix, or whether the `Dockerfile` must install the fixed package. Remove an exception only when its CVE is fixed.
- Scheduled scans: compare the failing run with the last green run of the same workflow: `gh run list --workflow <name> --limit 10`. The change is usually in the base image or the CVE database, not in the repo.

### Breaking change in the new version

Read the release notes or changelog for the old and new versions. Check for removed or renamed flags, changed action inputs, changed defaults, and a new minimum toolchain version.

### Code, test, or lint failure

Reproduce the failing command at the run's commit. The command is in the failing workflow step, for example `dotnet test`, `cargo test`, or `go test`. Use `principle-fix-root-causes` to find the first wrong line, not the line where the check failed.

### Workflow or infrastructure failure

Check for a runner error, a timeout, a cancelled run, a cache problem, a missing permission or secret, or a transient network error. A rerun changes state on GitHub, so propose the rerun command and leave it to the user.

For a failing Dependabot PR, list open ones with `gh pr list --author app/dependabot --state open`, then read the PR body with `gh pr view <number>` for the dependency, the old and new versions, and the update type. The bump is rarely wrong. The failure usually names a companion change the bump needs: a restore or lockfile refresh such as `dotnet restore` or `cargo update`, a regenerated file, or a code update for a breaking API.

## Check before proposing

- Quote the failing log line in the report.
- Confirm every version number against the repo, the registry, or GitHub, and name the source. Do not write a version from memory.
- If the log does not settle the cause, state which observation is missing and give the one read-only command that would get it.

## Report the fix

Return these sections:

- Run: link, workflow, job, failing step, and commit.
- Root cause: one or two sentences with the quoted error line.
- Fix: each file and the exact edit, or each command to run. Show old and new lines for small edits. Explain why this version or change.
- Local checks: the command from the failing workflow step, run on a branch with the proposed fix, and the result that shows the fix worked. Include the restore, lockfile refresh, or rebuild the change needs, such as `dotnet restore`, `cargo check`, or `go mod tidy`, when dependencies or generated files change.
- Follow-ups: a stale exception to remove, a breaking change for callers, or another place with the same fault.

Propose only. Apply the fix in a later turn only if the user asks.
