---
name: e
description: ហៅ Executor Agent (Gemini Helium Medium) មកអនុវត្ត និង verify តាមផែនការដែលបានអនុម័ត
---

# `/e` — Run Executor Subagent (`Gemini Helium (Medium)`)

When the user invokes `/e` (optionally with extra instructions or tweaks):

1. **Confirm an approved plan exists:** Use the latest approved plan from `planner` (or the user's explicit instruction). If there is no clear approved plan in the conversation yet, ask the user to confirm or run `/p` first instead of guessing.
2. **Reuse or invoke `executor`:** First call `manage_subagents` with `Action: "list"`.
   - **If an `executor` subagent already exists in this conversation** (and the user did **not** explicitly ask to create a new/fresh one): send the approved plan to it via `send_message` using its existing `conversationId`. Do **not** call `invoke_subagent` and do **not** kill idle `executor` subagents.
   - **Otherwise** (no `executor` exists yet, or the user explicitly asked for a new one): call `invoke_subagent` with:
     - `TypeName`: `"executor"`
     - `Role`: brief 2–5 word task-specific executor role (e.g., `"UI Fix Executor"`)
     - `Model`: `"Gemini Helium (Medium)"` (unless the user explicitly requested a different model)
     - `Prompt`: pass the complete approved plan verbatim (including any user tweaks), target file paths, `AGENTS.md` compliance requirements, and verification steps (e.g., check `package.json` scripts such as `npm run build`, plus `360px`/`390px` mobile checks for overlay/sticky/floating UI edits). Tell `executor` to stop and report back if blocked or if verification fails twice.
   - For either path, include the complete approved plan verbatim, target file paths, `AGENTS.md` compliance requirements, verification steps, and the stop-on-block instruction.
3. **Wait & report:** Stop calling tools after messaging or invoking `executor` until it responds. Then share a concise summary of changed files, actual verification/build output, and any remaining items.
4. **Model/quota error guard:** If `Gemini Helium (Medium)` is unavailable or hits a quota limit, report the error and ask the user before switching models.
