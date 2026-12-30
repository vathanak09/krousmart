---
name: p
description: ហៅ Planner Agent (Gemini Helium XHigh) មកវិភាគ និងសរសេរផែនការ (read-only មិនកែកូដ)
---

# `/p` — Run Planner Subagent (`Gemini Helium (XHigh)`)

When the user invokes `/p` with a task description:

1. **Gather relevant file paths first:** Because `planner` only has `read_file`, `search_web`, and `send_message`, quickly identify the relevant file/folder paths in the workspace (if the user didn't already list them) so `planner` can read them directly.
2. **Reuse or invoke `planner`:** First call `manage_subagents` with `Action: "list"`.
   - **If a `planner` subagent already exists in this conversation** (and the user did **not** explicitly ask to create a new/fresh one): send the task prompt to it via `send_message` using its existing `conversationId`. Do **not** call `invoke_subagent` and do **not** kill idle `planner` subagents.
   - **Otherwise** (no `planner` exists yet, or the user explicitly asked for a new one): call `invoke_subagent` with:
     - `TypeName`: `"planner"`
     - `Role`: brief 2–5 word task-specific planner role (e.g., `"Modal Layout Planner"`)
     - `Model`: `"Gemini Helium (XHigh)"` (unless the user explicitly requested a different model)
     - `Prompt`: include the user's request, the gathered absolute file paths, and instructions to remain strictly read-only and follow the `planner` output format (goal, files to change, ordered steps, `AGENTS.md` risks/constraints, verification plan, open questions).
   - For either path, include the user's request, gathered absolute file paths, and strict read-only instructions in the message.
3. **Wait & present for approval:** Stop calling tools after messaging or invoking `planner` until it responds. Then show the plan clearly to the user and **wait for approval** before messaging/invoking `executor` or modifying any files.
4. **Model/quota error guard:** If `Gemini Helium (XHigh)` is unavailable or hits a quota limit, report the error and ask the user before switching models.
