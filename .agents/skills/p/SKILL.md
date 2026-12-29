---
name: p
description: ហៅ Planner Agent (Gemini Helium XHigh) មកវិភាគ និងសរសេរផែនការ (read-only មិនកែកូដ)
---

# `/p` — Run Planner Subagent (`Gemini Helium (XHigh)`)

When the user invokes `/p` with a task description:

1. **Gather relevant file paths first:** Because `planner` only has `read_file`, `search_web`, and `send_message`, quickly identify the relevant file/folder paths in the workspace (if the user didn't already list them) so `planner` can read them directly.
2. **Invoke `planner`:** Call `invoke_subagent` with:
   - `TypeName`: `"planner"`
   - `Role`: brief 2–5 word task-specific planner role (e.g., `"Modal Layout Planner"`)
   - `Model`: `"Gemini Helium (XHigh)"` (unless the user explicitly requested a different model)
   - `Prompt`: include the user's request, the gathered absolute file paths, and instructions to remain strictly read-only and follow the `planner` output format (goal, files to change, ordered steps, `AGENTS.md` risks/constraints, verification plan, open questions).
3. **Wait & present for approval:** Stop calling tools after invoking `planner` until it responds. Then show the plan clearly to the user and **wait for approval** before invoking `executor` or modifying any files.
4. **Model/quota error guard:** If `Gemini Helium (XHigh)` is unavailable or hits a quota limit, report the error and ask the user before switching models.
