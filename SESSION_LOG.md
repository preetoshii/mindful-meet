# Mindful Meet — Full Development Session Log

This document captures the entire development history, decisions, and intentions behind Mindful Meet (originally "Breathe & Join") so a new AI session can pick up exactly where we left off.

---

## The Idea

A Chrome extension that adds an intentional pause before joining Google Meet calls. Instead of clicking Join and rushing in, users get a moment to breathe and set an intention. The core belief: even 60 seconds of grounding can meaningfully change how you show up in a meeting.

## Project Evolution

### Phase 1: "Breathe & Join" (V1)
Started as a simple breathing-only extension:
- Replaced Google Meet's "Join" button with "Breathe & Join"
- Showed a breathing circle overlay with box breathing (inhale/hold/exhale/hold)
- Progress ring on a disabled Join button that filled with each breath
- After N breaths, Join button enabled

### Phase 2: "Mindful Meet" (V2 — Current)
Evolved into a multi-step mindful meeting prep tool:
- Intention setting step (pill chips, multi-select)
- Breathing step (multiple presets including Wim Hof)
- In-meeting floating intentions
- Side panel settings with live preview
- Full customization

---

## Architecture

### Files
```
mindful-meet/
├── manifest.json           # Manifest V3, sidePanel + storage permissions
├── background.js           # Opens side panel on icon click
├── content.js              # Main content script — overlay, breathing, intentions, floating text
├── content.css             # All overlay/button styles
├── sidepanel.html          # Settings UI
├── sidepanel.js            # Settings logic, presets, live preview, theme toggle
├── sidepanel.css           # Side panel styles with dark mode
├── icons/                  # 16/48/128px PNGs
├── SPEC.md                 # Original V1 spec (outdated but has selector research)
├── STORE_LISTING.md        # Chrome Web Store listing template (filled in)
└── SESSION_LOG.md          # This file
```

### Key Technical Decisions

**Finding the Join button**: Uses a 4-tier cascading fallback:
1. XPath-style text match ("Join now" / "Ask to join" / "Join anyway")
2. `jslog` attribute (`button[jslog^="229881"]`)
3. `data-promo-anchor-id="w5gBed"`
4. Class prefix `UywwFc-LgbsSe` (least stable)

**Button interception**: Instead of replacing the button (which broke styling), we hide the original text span with `visibility: hidden`, overlay our own "Mindful Join" span, and intercept clicks with `stopImmediatePropagation` on capture phase.

**Clicking the real Join button**: Full pointer event sequence (pointerdown → mousedown → pointerup → mouseup → click) because Meet's Wiz/jscontroller framework expects it.

**Theme detection**: Samples page background 500ms after load to detect dark/light (works with future Meet dark mode or third-party extensions). Hardcoded light for now since Meet web doesn't have dark mode.

**Session memory**: Uses `sessionStorage` keyed by meeting code (e.g. `abc-defg-hij`) to prevent re-triggering on re-join. Clears automatically when tab closes.

**Skip tokens**: 3 skips stored in `localStorage`, refill after completing one full breathwork session. Depleted state shows "Skips refilled next session."

---

## The Overlay Flow

```
Click "Mindful Join" →
  White overlay fades in →
    Step 1: Intentions ("Any intentions?") — if enabled
      Multi-select pills, custom add, X remove, reset defaults
      "Next" or "Join" button depending on breathwork toggle
    Step 2: Breathwork — if enabled
      Breathing circle (expand=inhale, contract=exhale)
      Progress ring fills on join button
      Skip button (limited tokens)
      Phase labels with proportional fade timing
    → Join unlocks, motivational quote (only if no intentions selected)
    → Clicking Join: overlay stays visible, real button clicked underneath
    → In meeting: floating intentions cycle every 30s with leaf icon
```

---

## Breathing Engine

### Simple Presets
| Preset | Inhale | Hold | Exhale | Breaths | Duration |
|---|---|---|---|---|---|
| Calm | 4s | 5s | 6s | 3 | 60s |
| Focus | 4s | 4s | 4s | 4 | 64s |
| Energize | 3s | 0s | 3s | 8 | 48s |
| Deep Relax | 4s | 7s | 8s | 2 | 52s |

All use a single hold value for both hold phases. Hold text is hidden when <= 1s.

### Wim Hof (Multi-Step)
A separate engine that runs step sequences:
1. Power breaths: fast inhale/exhale ("Fully in" / "Let go"), configurable count per round
2. Manual hold: "Tap when ready to release" with running timer, click anywhere to advance
3. Recovery breath: single deep inhale
4. Timed hold: 15s with full lungs

- Default: 1 required round, 10 power breaths per round
- Loops infinitely after required rounds (join unlocks at threshold)
- Circle border fills as conic-gradient progress during power breaths
- Required rounds configurable (1-5), power breaths configurable (5-50)

### Circle Direction
Expand on inhale, contract on exhale — matches Apple Watch Breathe, Calm, Headspace.

### Phase Text Fade
Proportional to breath speed: `min(750, max(200, shortest_phase * 0.2))`. Pre-leads by the same amount so text appears right as the phase starts. Fast presets (Energize, Wim Hof) get faster fades.

---

## Side Panel Settings

- **Intention step** toggle
- **Breathwork step** toggle
- **Pattern presets**: Calm, Focus, Energize, Deep Relax, Wim Hof
  - Selecting a preset animates sliders smoothly (step=0.01 for continuous movement)
  - Wim Hof hides timing section entirely, shows "Required rounds" + "Power breaths per round"
- **Timing sliders**: Inhale, Hold, Exhale (step=0.01, snap to integer on release)
- **Required breaths stepper**: − / + with inline duration
- **Live preview**: mini breathing visualizer at bottom, restarts on value change, matches custom labels
- **Theme toggle**: sun/moon Lucide icons, bottom-right, with 3s-delayed reset button
- **Dark mode**: `data-theme` attribute driven, `prefers-color-scheme` default with manual override stored in `chrome.storage.sync`

---

## Data Storage

| Data | Storage | Key |
|---|---|---|
| Settings (toggles, timings, preset) | `chrome.storage.sync` | Direct keys |
| Wim Hof config override | `chrome.storage.sync` | `wimHofBreaths`, `wimHofRounds`, `multiStepConfig` |
| Intention presets/custom/removed | `chrome.storage.local` | `mindful_meetings_intentions` |
| Selected intentions for meeting | `sessionStorage` | `mindful_meetings_selected_<code>` |
| Session done flag | `sessionStorage` | `mindful_meetings_done_<code>` |
| Skip count | `localStorage` | `mindful_meetings_skips` |
| Theme override | `chrome.storage.sync` | `themeOverride` |

---

## UI Design Principles

- Google's visual language: Google Sans font, #1a73e8 accent, #dadce0 borders, pill shapes
- Spacious and airy: generous margins, centered layouts, minimal text
- Progressive disclosure: breathing config hidden when breathwork off, Wim Hof config replaces timing
- Smooth transitions everywhere: fade in/out overlays, animated slider positions, soft pill animations
- Two-stage overlay entrance: white bg fades in first, then content fades in on top
- Two-stage exit: content fades out, then bg fades out
- No layout shifting: elements use opacity/pointer-events rather than display toggles where possible

---

## In-Meeting Floating Intentions

- Detected via polling for `button[aria-label="Leave call"]` every 500ms after join
- Small italic text at top-center with Lucide leaf icon
- Semi-transparent white (`rgba(255,255,255,0.7)`) with text shadow
- Multiple intentions cycle every 30s with fade transition
- Removed when leave button disappears (meeting ended)

---

## Extension Identity

- **Name**: Mindful Meet
- **Version**: 2.0
- **Manifest**: V3
- **Permissions**: `storage`, `sidePanel`
- **Host**: `https://meet.google.com/*`
- **Side panel**: Opens on extension icon click via `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`
- **Gear icon**: On the "Mindful Join" button itself, sends message to background to open side panel

---

## Recent Changes (Latest Session)

### Wim Hof Breathing Support
- Added "Wim Hof" as a multi-step breathing preset alongside Calm/Focus/Energize/Deep Relax
- Multi-step engine: runs step sequences (cycle → manual hold → recovery → timed hold)
- Custom labels: "Fully in" / "Let go" for power breaths, "Final breath in" / "Let go and hold" for the last breath before retention
- Final breath has a longer inhale (min 3s) for drama/preparation
- Manual hold: shows timer inside the circle with "Tap when ready to release", click anywhere to advance
- Circle border becomes conic-gradient progress (fills blue as breaths progress within each round)
- Default: 1 required round, 10 power breaths per round
- Loops infinitely after required rounds (join unlocks at threshold, breathing continues)
- Sidebar: "Required rounds" + "Power breaths per round" steppers replace timing sliders when Wim Hof selected
- Timing section fully hidden (not just disabled) for Wim Hof
- Smooth cross-fade transition when switching between simple and Wim Hof config in sidebar

### Sidebar Preview
- Wim Hof preview shows full multi-step sequence (power breaths → hold → recovery → hold) with custom labels
- Regular preview uses proportional fade timing matching the real engine

### Phase Text Fade Timing
- Now proportional to breath speed: `min(750, max(200, shortest_phase * 0.2))`
- Fast presets (Energize, Wim Hof) get snappy ~200ms fades, slow presets get smooth 750ms
- Pre-lead time matches fade duration so text appears right as phase starts

### In-Meeting Floating Intentions
- Uses custom `lotusicon.png` (declared as web_accessible_resource in manifest)
- Non-italic text
- 14px lotus icon at 70% opacity next to intention text

### UI Polish
- Breathwork step now properly fades in (double-rAF fix)
- No round indicator text (removed entirely)
- Config swap (simple ↔ Wim Hof) uses 300ms cross-fade
- 48px spacing between "Required rounds" and "Power breaths per round"

### File Changes
- `lotusicon.png` added to project root
- `manifest.json`: added `web_accessible_resources` for lotus icon
- `content.js`: ~1050 lines, multi-step engine, proportional fade, arc progress, tap-to-release inside circle
- `sidepanel.js`: ~540 lines, Wim Hof steppers, config cross-fade, full multi-step preview

---

## Known Issues / Incomplete Items

1. **Intentions pill animations**: Basic `pillIn` keyframe added but delete animation not yet smooth (pills just disappear and re-render)
2. **Store listing**: Template ready in STORE_LISTING.md, needs screenshots and promotional tiles
3. **SPEC.md**: Outdated (still describes V1). SESSION_LOG.md is the current source of truth.
4. **Meeting URL regex**: `[a-z]{3}-[a-z]{4}-[a-z]{3}` — might not cover all Meet URL formats
5. **Google class name fragility**: All fallback selectors could break on a Meet redesign. Text-based matching (Strategy 1) is most resilient.
6. **Sidebar preview for Wim Hof**: Shows abbreviated sequence (3 power breaths preview) — could be more faithful
7. **Wim Hof arc progress**: Uses conic-gradient-as-border technique; resets each round. Could use smoother per-breath animation transitions.

---

## Philosophy

From the store listing: "I built Mindful Meet because I kept noticing the same pattern: I'd rush from one thing to the next, click Join, and be in a meeting before I'd even taken a breath. I knew that pausing for even 30 seconds to breathe and set a simple intention completely changed how I showed up. But I'd forget. Every time. So I built the reminder into the moment itself."

Research backing: Stanford Medicine (2023) found structured breathing more effective than meditation for stress reduction. Frontiers in Psychology showed diaphragmatic breathing lowers cortisol in under a minute. Harvard documented parasympathetic activation within seconds of deep breathing.

The extension is designed to be the gentlest possible nudge — short enough to never feel like a burden, present enough to become a habit, and always skippable for those moments when you're just late.
