# Krou.Smart Workspace Guidelines

## Mobile-Safe Pop-ups, Modals, Dropdowns, and Toasts (Mandatory)

From now on, **every pop-up, modal, custom dropdown/popover, toast, drawer, and floating bar** in this app MUST never overlap sticky navigation/headers or clip horizontally/vertically on mobile viewports (`360px`–`430px`).

### 1. Strict Z-Index Layering Scale (`src/index.css`)
- `z-30`: Unified sticky top header stack (Admin/Teacher Impersonation Banner + Mobile Top App Bar wrapped together in one `sticky top-0 z-30` container) and floating page action bars.
- `z-40`: Mobile fixed Bottom Navigation Bar (`safe-bottom`).
- `z-[60]`: **All** primary modals and drawers (`.ks-modal-backdrop`), guaranteed above both the top bar and bottom navigation bar.
- `z-[65]`: **All** custom System UI dropdown pickers (`AppSelect`, `AppCombobox`) and Khmer Calendar modals (`AppDatePicker`) using `.ks-picker-backdrop` so pickers inside modals stack cleanly without clipping.
- `z-[70]`: **All** toast notifications (`.ks-toast`), guaranteed above modals and sticky headers.
- **Never** use `z-50` modals, browser-native `<select>`/`<input type="date">` popups, or `fixed top-16 left-1/2 -translate-x-1/2` toasts.

### 2. Modals & Custom Popovers / Multi-Select Dropdowns
- Wrap every modal or rich multi-select dropdown panel in `.ks-modal-backdrop` (`fixed inset-0 z-[60]`, bottom-aligned on `< 640px` and centered on `sm:`).
- Use `.ks-modal-sheet` (scrollable body, `max-height: 88dvh`, `overflow-y: auto`, `overflow-x: hidden`, `overscroll-behavior: contain`, safe bottom inset) for standard scrolling sheets, or `.ks-modal-card` (`flex flex-col overflow-hidden max-h-[88dvh]`) when a modal needs a pinned header + internal scrollable content.
- **Never** anchor wide custom dropdowns with unguarded `absolute right-0` / `absolute left-0` on mobile — they clip past `x < 0` or `right > innerWidth` on narrow viewports. Render rich dropdowns/popovers using `.ks-modal-backdrop` + `.ks-modal-sheet` (bottom sheet on mobile, centered card on desktop) with backdrop click-to-dismiss.
- Inside modal rows, always apply `min-w-0` on flex children, `truncate` on long Khmer labels, and stack wide control rows vertically on mobile (`flex-col sm:flex-row`).

### 3. Native `<select>` Controls & Toolbars
- Standalone `<select>` elements inside flex toolbars must include `w-full sm:w-auto max-w-full` (and `min-w-0` on parent flex containers) so long Khmer labels never expand the page past `100vw`.
- Keep global guards in `src/index.css`: `html, body { overflow-x: clip; }`, `input, select, textarea, button { max-width: 100%; }`, `select { min-width: 0; }`.

### 4. Floating Bars & Bottom Nav Clearance
- Any floating action bar on mobile must sit cleanly above the fixed Bottom Navigation Bar using `bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4`, use `flex-wrap sm:flex-nowrap` to avoid horizontal clipping at `360px`, and pair with sufficient bottom padding (`pb-36 lg:pb-24`) on the underlying scrollable list.

### 5. Verification Before Completing UI Changes
- After editing any modal, dropdown, toast, or sticky/floating element, verify at mobile widths (`360px` and `390px`) that `document.documentElement.scrollWidth <= window.innerWidth`, every overlay stays within `[0, innerWidth]` and `[0, innerHeight]`, and no overlay is covered by the sticky top bar or bottom nav bar.

## Default Subagent Model Routing (`planner` & `executor`)

When invoking the workspace custom subagents defined in `.agents/agents/` via `invoke_subagent` (unless the user explicitly specifies a different model in their prompt):

- **`planner`** (`.agents/agents/planner.md`): Always pass `Model: "Gemini Helium (XHigh)"` for deep read-only analysis and planning. Because `planner` only has `read_file`, `search_web`, and `send_message`, gather and pass the relevant file paths in the prompt when delegating.
- **`executor`** (`.agents/agents/executor.md`): Always pass `Model: "Gemini Helium (Medium)"` for fast, quota-efficient implementation and verification.
- **Reuse existing subagents (default)**: Before calling `invoke_subagent` for `planner` or `executor`, always check `manage_subagents` (`Action: "list"`). If a `planner` or `executor` subagent already exists in the current conversation, **reuse it via `send_message`** using its existing `conversationId` instead of spawning a new one. Only call `invoke_subagent` to create a fresh subagent when none exists yet in this conversation or when the user explicitly asks to create a new one. Do not kill idle `planner` / `executor` subagents between tasks.
- **Approval gate**: After `planner` returns a plan, show it to the user and wait for approval before invoking `executor` (unless the user explicitly says to execute immediately).
- **Model errors / quota**: If a requested model is unavailable or hits a quota limit, tell the user and ask before switching to another model.
