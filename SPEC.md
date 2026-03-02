# Breathe & Join — Chrome Extension Spec

## The Idea

A micro-intervention: 5 deep breaths before joining a Google Meet call. That's it.

The insight is simple — taking 30 seconds to breathe before a meeting would ground most people and meaningfully improve how they show up. But nobody does it because there's no prompt, no friction, no reminder. You land on the lobby page, you click Join, you're in.

This extension inserts a thin layer of intentional pause between arriving on the Meet lobby and actually joining. It's short enough to never feel like a burden (~60 seconds), but present enough to become a habit.

---

## UX Flow

### 1. The Button Swap (Subtle)

When the user lands on a Google Meet lobby/prejoin page (e.g. `https://meet.google.com/abc-defg-hij`), the extension:

- Finds the blue **"Join now"** button (which may also read "Ask to join" or "Join anyway" depending on meeting permissions)
- Hides the original button
- Replaces it with a near-identical button that says **"Breathe & Join"** instead
- The replacement button matches the original's styling as closely as possible — same blue color, same rounded shape, same size. The only visible differences:
  - The text says "Breathe & Join"
  - Small grey text underneath reads **"~60 sec"** — a gentle signal that this won't take long

The extension should not draw attention to itself. No banners, no logos, no popups. Just a slightly different button label.

### 2. The Breathing Overlay

Clicking "Breathe & Join" triggers a full-screen white overlay (fully opaque,100% white) that covers the entire Meet lobby page. On this overlay:

#### The Breath Visualizer
- A **circle** drawn with a stroke (no fill), in a calm blue color (something close to Meet's own blue, e.g. `#1a73e8` or slightly softer)
- The circle **contracts** (scales down) during **inhale** — representing the lungs drawing inward
- The circle **holds** at contracted size during **hold**
- The circle **expands** (scales up) during **exhale** — representing the release
- All transitions use `ease-in-out` (or a custom cubic-bezier) to feel organic and breath-like
- The word **"Inhale"**, **"Hold"**, or **"Exhale"** appears centered inside (or just below) the circle, fading between states

#### The Breathing Pattern: Box Breathing (Modified)
Each breath cycle:
| Phase   | Duration |
|---------|----------|
| Inhale  | 4 sec    |
| Hold    | 4 sec    |
| Exhale  | 4 sec    |

- **5 complete cycles** = 60 seconds total
- No skip option — it's only 60 seconds, and offering an escape hatch defeats the purpose
- A subtle breath counter (e.g. "3 / 5") in small text so the user knows where they are
- No sound — silent by design

#### The Join Button (Locked → Unlocked)

Below the breath visualizer, a **"Join"** button sits in a **disabled state**:
- Greyed out, not clickable
- Its **border/outline acts as a progress ring** that fills up with each completed exhale
- The progress is **not linear** — it jumps forward in discrete steps at the end of each exhale (1/5, 2/5, 3/5, 4/5, 5/5), so it feels like each breath is literally unlocking the meeting
- When all 5 breaths complete:
  - The border completes its full ring
  - The button transitions from grey to the original blue
  - It becomes clickable
  - Clicking it triggers the **original** Google Meet join action (clicks the real hidden Join button)

### 3. After Joining

The overlay disappears. The real join button is clicked programmatically. The user enters the meeting. Nothing else happens.

---

## Implementation Plan

### Architecture: Chrome Extension (Manifest V3)

```
breathe-and-join/
├── manifest.json          # Extension manifest
├── content.js             # Content script — all DOM logic
├── content.css            # Styles for overlay, animations, button
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

No background script needed. No popup. No permissions beyond accessing Meet pages. This is a pure content-script extension.

### manifest.json

```json
{
  "manifest_version": 3,
  "name": "Breathe & Join",
  "version": "1.0",
  "description": "5 deep breaths before every Google Meet call.",
  "content_scripts": [
    {
      "matches": ["https://meet.google.com/*"],
      "js": ["content.js"],
      "css": ["content.css"],
      "run_at": "document_idle"
    }
  ],
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

### Key Technical Details

#### Finding the Join Button — The Hard Part

This is the single most fragile piece of the extension. Google Meet uses [Closure Compiler](https://developers.google.com/closure/compiler)-obfuscated class names (e.g. `UywwFc-LgbsSe`) that **can and do change between deploys**. Research into existing Google Meet extensions ([meet-meeting-joiner](https://github.com/esakki-selvaraj/meet-meeting-joiner), [gc-auto-join](https://github.com/erangakm/gc-auto-join-chrome-extension), [auto-join](https://github.com/lyubick/chrome-ext-google-meets-auto-join)) confirms this is the universal pain point — every extension that touches Meet's UI has to deal with selector instability.

**What we know from inspecting the live DOM (Feb 2026):**

The join button is a `<button>` element containing a `<span>` with text like "Join now", "Ask to join", or "Join anyway" depending on meeting permissions. There is **no iframe** — the button lives in the main document. The page is an SPA; the lobby view sets `data-is-prejoin="true"` on a container.

From the saved page snapshot, the join button has these attributes:
```
<button
  class="UywwFc-LgbsSe ... tusd3 IyLmn QJgqC"
  jslog="229881; track:click"
  data-promo-anchor-id="w5gBed"
  jscontroller="O626Fe"
>
  <span jsname="V67aGc" class="UywwFc-vQzf8d">Join anyway</span>
</button>
```

Key distinguishing features vs. other buttons on the page:
- It's the **only** button with the `UywwFc-` class prefix (other buttons use `mUIrbf-` or `vNWS4-`)
- It's the **only** button with `data-promo-anchor-id="w5gBed"`
- Its text span uses `UywwFc-vQzf8d` (unique class prefix among button labels)
- Its `jslog` starts with `229881`

**Selector strategy — cascading fallback chain:**

We try these in order. The first one that returns a result wins.

| Priority | Strategy | Selector | Stability |
|---|---|---|---|
| 1 | **XPath by text** | `//button[.//span[contains(text(),'Join')]]` filtered to exclude "Join and use a phone" | ⭐⭐⭐ Highest — text is user-facing and changes rarely |
| 2 | **jslog attribute** | `button[jslog^="229881"]` | ⭐⭐⭐ Logging IDs tend to be stable across deploys |
| 3 | **data-promo-anchor-id** | `button[data-promo-anchor-id="w5gBed"]` | ⭐⭐ Promo IDs are semi-stable |
| 4 | **Class prefix** | `button[class*="UywwFc-LgbsSe"]` | ⭐ Fragile — obfuscated name changes with Closure rebuilds |

For **Strategy 1 (XPath)**, the logic is:
```js
function findJoinButtonByText() {
  const buttons = document.querySelectorAll('button');
  for (const btn of buttons) {
    const span = btn.querySelector('span');
    if (!span) continue;
    const text = span.textContent.trim();
    if (
      (text === 'Join now' || text === 'Ask to join' || text === 'Join anyway') &&
      !text.includes('phone')  // exclude "Join and use a phone for audio"
    ) {
      return btn;
    }
  }
  return null;
}
```

This is more robust than XPath because it gives us fine-grained control over the match.

**Timing — MutationObserver:**

Google Meet renders the lobby dynamically. The Join button may not exist when our content script first runs. We use a `MutationObserver` on `document.body` watching for `childList` and `subtree` changes. When we detect a button matching our selectors, we perform the swap. The observer disconnects after the swap succeeds.

```js
const observer = new MutationObserver(() => {
  const joinBtn = findJoinButton(); // tries all strategies
  if (joinBtn && !joinBtn.dataset.breatheSwapped) {
    swapButton(joinBtn);
    observer.disconnect();
  }
});
observer.observe(document.body, { childList: true, subtree: true });
```

**Page-type guard:**

We only activate on actual meeting lobby URLs (not the Meet homepage, settings, etc.):
```js
const isMeetingLobby = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{4}/.test(location.href);
```

#### The Button Swap

1. Hide the original join button with `display: none`
2. Insert a cloned button (or new element styled identically) in its place
3. The new button:
   - Inherits the original's computed styles (background color, border radius, padding, font)
   - Changes only the inner text to "Breathe & Join"
   - Adds a small `<div>` underneath with "~60 sec" in `#999` at ~11px

#### The Overlay

A single `<div id="breathe-overlay">` appended to `document.body`:
- `position: fixed; inset: 0; z-index: 99999`
- Fully opaque background — **white** in light mode, **dark (#202124)** in dark mode (see Dark Mode section below)
- `display: flex; flex-direction: column; align-items: center; justify-content: center`
- Contains:
  - The breathing circle (SVG or pure CSS `border-radius: 50%` div with border)
  - Phase label ("Inhale" / "Hold" / "Exhale")
  - Breath counter ("3 / 5")
  - The locked Join button with progress border

#### The Breathing Circle Animation

Using CSS `transform: scale()` driven by JS timers:

```
Inhale (4s):  scale 1.0 → 0.6   ease-in-out
Hold   (4s):  hold at 0.6
Exhale (4s):  scale 0.6 → 1.0   ease-in-out
```

JS controls the phase transitions with `setTimeout` chains. CSS handles the smooth interpolation via `transition: transform <duration>s ease-in-out`.

#### The Progress-Ring Join Button

The "Join" button's border is actually an **SVG circle** used as a progress ring:
- `stroke-dasharray` and `stroke-dashoffset` control how much of the ring is filled
- After each exhale completes, the offset animates to show the next 1/5 filled
- This gives the "your breath is unlocking it" feel
- The fill animation itself uses `ease-out` so it feels like a satisfying click into place

#### Triggering the Real Join

When the user clicks the now-enabled Join button:
1. Remove the overlay
2. Un-hide the original Meet join button
3. Click it using a **trusted event dispatch** sequence:

```js
function clickRealJoinButton(btn) {
  btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}
```

Research into existing Meet extensions ([ref](https://stackoverflow.com/questions/75668350)) shows that a bare `.click()` can sometimes fail because Meet's internal framework (Wiz/jscontroller) listens for the full pointer event sequence. Dispatching the full chain is more reliable. If even that fails, we fall back to `btn.click()` as a last resort.

### Edge Cases to Handle

| Case | Handling |
|---|---|
| User navigates to Meet homepage (not a meeting) | Don't activate — URL regex guard only matches `meet.google.com/[a-z]{3}-[a-z]{4}-[a-z]{4}` pattern |
| Join button hasn't rendered yet | `MutationObserver` watches for it, swaps when found. Observer has a 30-second timeout to avoid running forever |
| User closes/refreshes mid-breathing | No state to persist — just resets cleanly |
| Multiple join buttons (e.g. "Join and use phone") | Text-match strategy specifically targets "Join now" / "Ask to join" / "Join anyway" — excludes compound labels like "Join and use a phone for audio" |
| Button text is in a different language | Strategy 2-4 in the fallback chain don't depend on text. Strategy 1 (text match) would miss non-English, but the attribute-based fallbacks catch it |
| Google changes their class names | Expected to happen periodically. The 4-tier fallback chain means all 4 strategies would have to break simultaneously. XPath-by-text (Strategy 1) is immune to class name changes |
| Meet's SPA navigation (joining from another Meet page) | Re-run detection on URL changes via `popstate` / `hashchange` listeners, or re-observe on navigation |
| `.click()` doesn't trigger the join | Full pointer event sequence dispatched (pointerdown → mousedown → pointerup → mouseup → click) with `.click()` as final fallback |

### What We're NOT Building

- No settings page
- No popup UI
- No analytics / tracking
- No account / login
- No background process
- No communication with any server
- No storage of any data

---

## Dark Mode Support

Google Meet defaults to a dark UI. The overlay and all extension-injected elements should respect this.

### Detection

Meet's dark mode applies `background-color: rgb(32, 33, 36)` (i.e. `#202124`) to the `<body>`. We detect dark mode by checking:

```js
const isDark = window.getComputedStyle(document.body).backgroundColor !== 'rgb(255, 255, 255)';
```

Or more robustly, parse the RGB values and check if the luminance is below a threshold. This check happens once when the overlay is created.

### Color Mapping

| Element | Light Mode | Dark Mode |
|---|---|---|
| Overlay background | `#ffffff` | `#202124` |
| Phase label text ("Inhale", etc.) | `#202124` | `#e8eaed` |
| Breath counter text | `#999999` | `#9aa0a6` |
| Breathing circle stroke | `#1a73e8` | `#8ab4f8` (Meet's dark-mode blue) |
| Disabled Join button text | `#999999` | `#9aa0a6` |
| Disabled Join button background | `#f1f3f4` | `#3c4043` |
| Enabled Join button background | `#1a73e8` | `#8ab4f8` |
| Enabled Join button text | `#ffffff` | `#202124` |
| Progress ring (unfilled) | `#dadce0` | `#5f6368` |
| Progress ring (filled) | `#1a73e8` | `#8ab4f8` |

The extension applies a `data-theme="dark"` or `data-theme="light"` attribute on the overlay root and uses CSS variables to cascade the right colors.

---

## Tuning Notes

- **Breathing timing** is defined as constants (`INHALE_MS`, `HOLD_MS`, `EXHALE_MS`, `BREATH_COUNT`) at the top of `content.js`. Currently 4/4/4 × 5 = 60s. If it feels too long once built, tuning to 3/3/3 (= 45s) is a one-line change. The "~60 sec" label should update to match.
- **Circle scale range** (1.0 ↔ 0.6) can be adjusted if the visual feels too subtle or too dramatic.
- **All selector strategies** for the join button are in a single `findJoinButton()` function — easy to update when Google changes their DOM.

---

## Testing & Iteration

No build tools, no bundling. The extension is just raw files and Chrome.

### First-Time Setup

1. Open Chrome → navigate to `chrome://extensions`
2. Toggle **Developer mode** on (top-right)
3. Click **Load unpacked** → select the `breathe-and-join/` project folder (the one containing `manifest.json`)
4. The extension card appears — it's now running

### Edit → Reload → Test Loop

After every code change:

1. Go to `chrome://extensions`
2. Click the **↻ reload** button on the Breathe & Join card
3. Reload the Google Meet test page (`Cmd+R`)
4. Changes are live — test immediately

### Test Pages

Any Google Meet URL with the `xxx-xxxx-xxxx` pattern works as a test page, even if the meeting doesn't exist:

- `https://meet.google.com/abc-defg-hij`

The lobby renders the Join button regardless of whether the meeting is real. No need for a scheduled meeting or another person.

### Debugging

- **DevTools on the Meet page** (`Cmd+Option+I`) — our content script logs to the Console tab here
- **Elements tab** — inspect the injected overlay, breathing circle, progress ring, etc.
- **`chrome://extensions`** — shows extension errors on the card if something fails to load
