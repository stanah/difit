# AI Annotations Design

Feature branch: `feat/makaizou`

## Problem

Reviewers need help understanding code changes. AI coding agents can generate explanations of why files were changed and what specific code sections do, but there's no standard way to feed that information into a diff viewer.

## Goals

- Display AI-generated annotations (file-level reasons + inline comments) in the diff UI
- Use a structured JSON format that AI agents can easily produce
- Auto-detect annotation files based on the current diff context
- Provide JSON schema and prompt templates so any AI agent can generate annotations

## Non-Goals (Phase 2+)

- Clipboard copy for quick AI queries (e.g., "explain this line")
- Full prompt template suite for Claude Code, Kiro-cli, Codex
- Annotation generation CLI command

## Approach: Self-describing annotation files

Each annotation file is a standalone JSON file stored in `.difit/annotations/`. The file contains metadata describing which diff context it applies to. difit scans the directory and matches files to the current diff context automatically.

### Why this approach

- AI agents generate one file per annotation set (no index to maintain)
- Metadata inside the file enables flexible matching (branch names, commit hashes, prefixes)
- No naming convention required; filenames can be human-readable
- Aligns with existing `DiffContextStorage` patterns (`baseCommitish` / `targetCommitish`)

## JSON Schema

```jsonc
{
  "$schema": "https://difit.dev/schemas/annotations-v1.json",
  "version": 1,

  // Which diff context this annotation applies to
  "context": {
    "base": "main", // branch name, commit hash, "STAGED", "WORKING"
    "target": "feat/auth", // same
    "repository": "stanah/difit", // optional: repository identifier
  },

  // Overall diff summary
  "summary": "Add JWT authentication middleware and update user model.",

  // Per-file annotations
  "files": {
    "src/middleware/auth.ts": {
      "reason": "New file: JWT verification middleware that validates request headers.",
      "comments": [
        {
          "line": 15,
          "side": "new",
          "body": "Token expiration check happens here",
        },
        {
          "line": [23, 30],
          "side": "new",
          "body": "Error handling: returns 401 for invalid tokens",
        },
      ],
    },
    "src/models/user.ts": {
      "reason": "Added passwordHash field and strengthened validation",
      "comments": [],
    },
  },
}
```

### Field definitions

| Field                  | Type                       | Required | Description                                  |
| ---------------------- | -------------------------- | -------- | -------------------------------------------- |
| `version`              | `1`                        | yes      | Schema version                               |
| `context.base`         | string                     | yes      | Base ref (branch, hash, "STAGED", "WORKING") |
| `context.target`       | string                     | yes      | Target ref                                   |
| `context.repository`   | string                     | no       | Repository identifier                        |
| `summary`              | string                     | no       | Overall diff summary                         |
| `files`                | object                     | yes      | Map of file path to file annotation          |
| `files[path].reason`   | string                     | yes      | Why this file was changed/added              |
| `files[path].comments` | array                      | no       | Inline comments                              |
| `comments[].line`      | number \| [number, number] | yes      | Line or line range                           |
| `comments[].side`      | `"new"` \| `"old"`         | yes      | Which diff side                              |
| `comments[].body`      | string                     | yes      | Comment text                                 |

## Storage

```
<repo-root>/
  .difit/
    annotations/
      review-auth-feature.json
      quick-note-on-perf.json
```

- `.difit/` is NOT added to `.gitignore` by default (annotations can be shared with the team)
- Users may add `.difit/` to `.gitignore` if they prefer local-only annotations

## Context Matching

When the diff context changes, difit matches annotation files using these rules in priority order:

1. **Exact match**: `context.base` == currentBase AND `context.target` == currentTarget
2. **Hash prefix match**: commit hash prefix (7+ characters) matches
3. **Branch name resolution**: branch name resolves to the same commit via `git rev-parse`
4. **Conflict resolution**: most specific match wins (full hash > short hash > branch name)

## API

New endpoint:

```
GET /api/annotations?base=<base>&target=<target>
```

Returns matched annotation data or empty object if no match.

## Server Changes

- New module `src/server/annotations.ts`:
  - `loadAnnotations(repoPath, base, target)`: scan `.difit/annotations/`, validate, match
  - `validateAnnotation(data)`: validate against JSON schema
- Register `/api/annotations` endpoint in `server.ts`
- Add `.difit/annotations/` to file watcher for live reload

## UI Changes

### File header annotation

A collapsible banner above each file's diff showing the `reason` field:

- Blue/gray background to distinguish from user comments
- "AI annotation" label
- Collapsed by default (configurable)
- Click to expand/collapse

### Inline comments

Displayed below the relevant diff line, similar to existing comment display:

- Distinct background color (light blue/purple) vs user comments
- Robot icon prefix to indicate AI-generated
- Global toggle to show/hide all AI annotations

### Overall summary

If `summary` field is present, display at the top of the diff view as a collapsible info panel.

## Validation

- Server validates annotation files on load
- Invalid files are skipped with console warning
- TypeScript types in `src/types/annotations.ts`
- JSON Schema file at `schemas/annotations-v1.json` for external tool reference

## Phases

### Phase 1 (this PR)

- JSON schema definition (`src/types/annotations.ts` + `schemas/annotations-v1.json`)
- `.difit/annotations/` scanner and matcher (`src/server/annotations.ts`)
- API endpoint (`GET /api/annotations`)
- File header annotation display in UI
- Inline comment display in UI
- Show/hide toggle for AI annotations
- File watcher integration

### Phase 2 (future)

- Clipboard copy for line-level AI queries ("explain this code")
- Prompt templates for Claude Code, Kiro-cli, Codex
- SKILL.md integration for annotation generation
