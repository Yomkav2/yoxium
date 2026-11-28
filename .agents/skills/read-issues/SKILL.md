---
name: read-issues
description: Read, inspect, check, and troubleshoot Gitea issues for the Yoxium project (repository TinyTosha/Yoxium at http://83.143.112.6:3000). Use whenever the user mentions an issue or bug by number (e.g. #33, #27, "пофикси #33", "исправь #33", "чекни #33", "глянь issue 33", "check issue 33", "посмотри тикет 33"), asks to check or list issues/bug reports, or refers to any issue/ticket in Yoxium.
---

# Yoxium Read Issues Skill

This skill provides an automated, project-native way to inspect, read, and understand issues from the Yoxium Gitea repository (`TinyTosha/Yoxium`).

## When to Use

Trigger this skill **immediately** whenever:
- The user mentions an issue by number: `#33`, `#27`, `#12`, etc.
- The user asks to fix or check a bug by issue reference: *"пофикси #33"*, *"исправь баг в #28"*, *"чекни #31"*, *"что в issue 32?"*, *"посмотри тикет 25"*.
- The user asks to see current open issues or search bugs: *"какие есть открытые issue?"*, *"найди issue про SoundCloud"*.

---

## Workflow: Fixing an Issue (`#<number>`)

When asked to fix or investigate an issue (e.g. "пофикси #33"):

### Step 1: Read the Issue Details First
Run the project script before writing or changing any code:
```bash
./scripts/issues.mjs <number>
# Or via bun:
bun run issues <number>
```
*Example:* `./scripts/issues.mjs 33`

The script will fetch and output:
- **Title, Author & State** (e.g. `CLOSED` / `OPEN`)
- **Labels** (e.g. `Windows`, `Баг`, `Срочный фикс`)
- **Full Description & Repro Steps**
- **Discussion Comments** (if any)
- **Attached Images / Screenshots**: automatically downloaded to `/tmp/gitea-attachments/`

### Step 2: Inspect Attached Screenshots (if any)
If the issue output lists attached images:
```text
### Attached Images & Screenshots (1):
- image.png (809.2 KB)
  Local Path: /tmp/gitea-attachments/issue_27_image.png
```
Use the **`Read` tool** on `Local Path` (`/tmp/gitea-attachments/...`) to visually inspect the bug report screenshot.

### Step 3: Investigate & Implement the Fix
- Locate relevant code in `src/` (frontend) or `src-tauri/` (backend).
- Follow the architectural constraints in `AGENTS.md`.
- Test the fix (`bun run build` for frontend, `cargo check` for backend).

### Step 4: Reference the Issue in Commit Message
Always link the issue in the commit or changelog using `refs #<number>`:
```bash
git commit -m "fix(soundcloud): fix HLS audio streaming; refs #33"
```

---

## CLI Reference (`scripts/issues.mjs`)

The project script is located at `scripts/issues.mjs` and supports the following commands:

```bash
# 1. Get issue details (shortcuts supported: just the number or #number)
./scripts/issues.mjs 33
./scripts/issues.mjs #33
./scripts/issues.mjs get 33

# 2. List open issues
./scripts/issues.mjs list

# 3. List all issues (including closed) or filter by state
./scripts/issues.mjs list --state all
./scripts/issues.mjs list --state closed --limit 10

# 4. Search issues by keyword
./scripts/issues.mjs search "SoundCloud"
./scripts/issues.mjs search "дзене"

# 5. Read only comments for an issue
./scripts/issues.mjs comments 32

# 6. Post a comment to an issue (requires GITEA_TOKEN)
./scripts/issues.mjs comment 33 "Исправлено в коммите 822ced2"

# 7. List repository labels
./scripts/issues.mjs labels
```

---

## Configuration & Environment Variables

The script defaults to the Yoxium repository on the local Gitea instance:
- `GITEA_BASE_URL`: `http://83.143.112.6:3000` (default)
- `GITEA_DEFAULT_OWNER`: `TinyTosha` (default)
- `GITEA_DEFAULT_REPO`: `Yoxium` (default)
- `GITEA_TOKEN`: Optional, required only for writing/posting comments
- `GITEA_ATTACHMENT_DIR`: `/tmp/gitea-attachments` (default)
