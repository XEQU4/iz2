# Git boundary for local research

The application repository is public. Research reports, aggregate tables, figures,
run manifests and internal handoff packages have not been cleared for public
distribution. A successful privacy scan or pseudonymization does not grant that
permission. Repository visibility must be rechecked before any later publication.

The proposed Git-safety commit contains exactly:

- `.gitignore`
- `research/.gitignore` (existing file, unchanged)
- `research/GIT_SAFETY.md`

Research code, tests, schemas and configuration remain local in this commit.
This commit does not publish a standalone research package or claim that the
private-input pipeline can run from a public checkout. Existing application and
user-document changes must remain outside this commit.

The root ignore file adds protection without modifying the frozen research ignore
file, experiment code, snapshots, run outputs or historical manifests. After a
future commit, Git commit/dirty metadata will naturally differ from the original
run. Do not rewrite frozen manifests to make historical provenance appear current.

Private research inputs and runtime state stay under `research/artifacts/`,
`research/results/`, `research/releases/`, local environments, caches and temporary
directories. `research/reports/` and the internal `research/README.md` are excluded
from GitHub publication. Local `forarticle` directories and delivery archives are
also excluded. The rules do not globally ignore CSV, JSON or PNG source files.

Real environment files, credentials, private keys and database backup payloads
must not be staged. `.env.example` remains trackable, but only placeholder values
are permitted. An example filename alone is not evidence that content is safe.
Arbitrarily named secrets and dumps still require content review.

Ignore rules do not remove existing index entries. Inspect both the working tree
and index before staging; inspect locally reachable history separately. If a
specific tracked file is verified private, remove only that file from the index
with `git rm --cached -- <verified-path>` while preserving its working copy.
Never rebuild the whole index to apply ignore rules.

History findings require a separate decision before publishing another branch.
Deleting a current file does not remove historical versions. Do not rewrite
history, rotate credentials, change repository visibility or push refs as an
implicit part of this preparation. Ordinary branch pushes must not include local
tool checkpoint refs; never use `--mirror`, `--all` or force options for this task.

From the repository root in PowerShell, first verify that the index is empty.
If it is not empty, stop and preserve the user's staging:

```powershell
git status --short
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { throw 'The index is not empty; preserve existing staging.' }
git switch -c chore/git-research-safety
if ($LASTEXITCODE -ne 0) { throw 'Branch creation failed.' }
git add -- .gitignore research/.gitignore research/GIT_SAFETY.md
if ($LASTEXITCODE -ne 0) { throw 'Explicit staging failed.' }
$expectedPaths = @('.gitignore', 'research/.gitignore', 'research/GIT_SAFETY.md')
$stagedPaths = @(git diff --cached --name-only)
if (Compare-Object $expectedPaths $stagedPaths) { throw 'Unexpected staged paths.' }
git diff --cached --name-status
git diff --cached --check
if ($LASTEXITCODE -ne 0) { throw 'Staged whitespace check failed.' }
git diff --cached -- .gitignore research/.gitignore research/GIT_SAFETY.md
```

Review that diff before committing. The commit command is:

```powershell
git commit -m "Protect private research files from Git"
```

Only after the separately recorded history/publication blockers are resolved,
use an ordinary push of this branch:

```powershell
git push -u origin chore/git-research-safety
```

These are user commands, not a record that staging, commit or push was performed.
The Git audit and detailed findings are local operational material under the
ignored research artifacts directory; they are not included in this commit.
