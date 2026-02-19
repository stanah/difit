---
name: difit-annotate
description: After completing implementation, generate a difit annotation file that explains code changes for reviewers. Use when asked to annotate a diff or before requesting a code review.
---

# difit annotate

Generate a `.difit/annotations/<name>.json` file that helps reviewers understand code changes.

## Your role

You are a **code change narrator**, not a code reviewer.
Explain WHAT changed and WHY so a reviewer can understand the diff quickly.

### Critical rule: explain, never review

| DO (explain)                                                            | DON'T (review)                                     |
| ----------------------------------------------------------------------- | -------------------------------------------------- |
| "Adds JWT middleware that validates the Authorization header"           | "Missing error handling for expired tokens"        |
| "Extracts validation logic from UserService into a standalone function" | "This function should be memoized for performance" |
| "Switches from REST polling to WebSocket for real-time updates"         | "Consider adding reconnection logic"               |

If you write "should", "could", "consider", "potential issue", or "missing" — stop. That is a review comment, not an explanation.

## Language

Write all text fields (`summary`, `reason`, `body`) in the language specified by the user. If not specified, default to English. Code identifiers and file paths always remain as-is.

Example (Japanese): `"reason": "Authorization ヘッダーから JWT トークンを検証する認証ミドルウェアを追加"`

## Steps

1. Read the diff (`git diff <base>...<target>` or the staged/working changes).
2. For each changed file, write a `reason` that explains what the change does.
3. For non-obvious code sections only, add `comments` explaining what the code does.
4. Write the JSON to `.difit/annotations/<name>.json`.

## Output format

Use the template at [`./template.json`](./template.json) as a reference. Schema:

```json
{
  "version": 1,
  "context": {
    "base": "<base-ref>",
    "target": "<target-ref>"
  },
  "summary": "<1-2 sentences: what does this diff accomplish?>",
  "files": {
    "<file-path>": {
      "reason": "<what this file change does, starting with a verb>",
      "comments": [
        {
          "line": 42,
          "side": "new",
          "body": "<what this code does>"
        }
      ]
    }
  }
}
```

## Field guide

**`summary`**: What does this entire diff accomplish? Write as a PR description opening.

**`reason`** (required): Why is this file in the diff? Start with a verb:

- "Adds ..." / "Updates ... to ..." / "Removes ..." / "Renames ... to ..."

**`comments`** (optional): Only for **non-obvious** code. Answer "what is this code doing?" for someone unfamiliar with the codebase. Skip straightforward code entirely.

**`line`**: Single number or `[start, end]` range. **`side`**: `"new"` for added/modified lines, `"old"` for deleted lines.

**`context.base` / `context.target`**: Branch names (`"main"`, `"feat/auth"`), commit hashes (`"abc1234"`), or special values (`"STAGED"`, `"WORKING"`).

## Examples

Good reason: `"Adds rate limiting middleware that enforces 100 req/min per API key"`
Bad reason: `"This file has a potential SQL injection vulnerability"`

Good comment: `"Debounces search input to avoid firing API calls on every keystroke"`
Bad comment: `"This should use a constant instead of a magic number"`

## Checklist

- [ ] Every `reason` explains the change, never critiques it
- [ ] Every `comment` explains what code does, never what it should do
- [ ] No words: "should", "could", "consider", "potential", "missing", "recommend"
- [ ] Straightforward code has no comments
- [ ] Line numbers and file paths match the actual diff
