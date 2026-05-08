# Chrome Web Store Listing — Mindful Meet

Use this template to fill out the Chrome Web Store Developer Dashboard.
Items marked [YOU] need your input. Everything else is pre-filled.

---

## Required Assets

### Extension Icon
- **Format:** PNG, 128x128px
- **File:** `icons/icon128.png`
- **Status:** Already exists (regenerate if you want a better design)

### Store Icon (shown in search results)
- **Format:** PNG, 128x128px
- Same file as above: `icons/icon128.png`

### Screenshots (minimum 1, maximum 5)
- **Format:** JPEG or PNG, 1280x800 or 640x400
- **Recommendation:** Provide 3-5 screenshots showing:
  1. The "Mindful Join" button on the Google Meet lobby (before clicking)
  2. The intentions selection screen ("Any intentions?")
  3. The breathing visualizer in action (circle expanded, "Inhale" text)
  4. The completion state (motivational quote + enabled Join button)
  5. The side panel settings (showing presets + sliders)
- **Status:** [YOU] — Take these screenshots from a live Meet page with the extension running

### Promotional Images (optional but recommended)

| Asset | Size | Notes |
|---|---|---|
| Small promo tile | 440x280 PNG | Shown in store collections/recommendations |
| Large promo tile | 920x680 PNG | Featured section on Chrome Web Store |
| Marquee promo tile | 1400x560 PNG | Top of Chrome Web Store homepage (if featured) |

- **Status:** [YOU] — Design these in Figma/Canva. Suggestion: show the breathing circle with "Mindful Meetings" text on a clean white/blue background.

---

## Listing Details

### Name
```
Mindful Meet
```
(11 chars — max 75)

### Short Description
```
Breathe and set an intention before every Google Meet call. Show up grounded in about 60 seconds.
```
(98 chars — max 132)

### Detailed Description
```
I built Mindful Meet because I kept noticing the same pattern: I'd rush from one thing to the next, click Join, and be in a meeting before I'd even taken a breath. I knew — from years of doing it — that pausing for even 30 seconds to breathe and set a simple intention completely changed how I showed up. More present. More calm. A better listener.

But I'd forget. Every time. There was nothing there to remind me.

So I built the reminder into the moment itself.

— WHY THIS WORKS —

The science is surprisingly clear on this. Research from Stanford Medicine (2023) found that structured breathing — even just a few slow breaths with extended exhales — was more effective at reducing stress and improving mood than traditional meditation. A study in Frontiers in Psychology showed that diaphragmatic breathing significantly lowers cortisol (the stress hormone) in under a minute. Harvard Medical School has documented that deep breathing activates the parasympathetic nervous system within seconds, shifting your body from "fight or flight" to "rest and connect."

The key finding: you don't need 20 minutes on a cushion. A few intentional breaths are enough to measurably shift your physiological state. The hard part was never the breathing — it was remembering to do it.

— WHAT IT DOES —

Mindful Meet replaces the "Join" button on Google Meet with "Mindful Join." Click it, and you get a gentle pause:

• Set an intention — Pick what matters to you for this meeting. "Be fully present." "Listen deeply." "Trust my gut." Select one or many. Your intentions float softly on screen during the call as a quiet anchor.

• Breathe — A guided breathing circle walks you through a few deep breaths. The circle expands as you inhale, contracts as you exhale. Choose from presets like Calm, Focus, Energize, or Deep Relax — or dial in your own timing.

Usually about 30–50 seconds of breathing (plus a short intention step if you use it), then you join your meeting. That's it. One tiny ritual, woven into a moment you were already going to have.

— THE DETAILS —

• Multiple breathing presets: Calm (4-3-6), Focus (4-4-4), Energize (3-0-3), Deep Relax (4-7-8)
• Fully customizable timing — adjust inhale, hold, exhale with sliders
• Intentions persist on screen during your meeting as a gentle reminder
• Skipping is allowed — limited skip tokens that refill after each completed session, because sometimes you're just late and that's okay (though I'd recommend it most for those moments)
• Smart enough to know when you're re-joining the same meeting — won't interrupt you twice
• Side panel settings with a live breathing preview so you can feel the pattern before you use it
• Everything is customizable. Everyone breathes differently
• Clean, minimal UI designed to feel like part of Google Meet, not bolted on
• Light and dark mode
• Zero data collection. No accounts. No tracking. No servers. Everything stays on your device.

Built for anyone who believes that how you show up matters — and that the smallest rituals can make the biggest difference.
```

### Category
```
Productivity
```

### Language
```
English
```

---

## Privacy

### Single Purpose Description
```
Guides users through a brief breathing exercise and intention-setting step before joining Google Meet calls, promoting mindfulness and presence in meetings.
```

### Permission Justifications

| Permission | Justification |
|---|---|
| `storage` | Stores user preferences (breathing timing, feature toggles, intention presets) locally and synced across Chrome profiles. No data leaves the device. |
| `sidePanel` | Displays the extension's settings panel in Chrome's sidebar for configuring breathing patterns and feature toggles. |
| Host permission: `meet.google.com` | The extension modifies the Google Meet lobby page to add the "Mindful Join" button and breathing overlay before the user joins a call. |

### Privacy Policy
```
[YOU] — If your extension collects no user data (ours doesn't), you can either:
1. Write a simple one-paragraph policy stating "Mindful Meet does not collect, store, or transmit any personal data. All settings are stored locally on your device using Chrome's built-in storage API."
2. Host it as a plain text page on a GitHub Pages URL or similar.
3. The Chrome Web Store may allow you to skip this if you check "I do not collect any user data."
```

### Data Usage Disclosures
- **Does this extension collect user data?** No
- **Does this extension sell user data?** No
- **Does this extension use data for purposes unrelated to the extension's core functionality?** No
- **Does this extension use data for creditworthiness or lending purposes?** No

---

## Store Listing URLs

### Website
```
https://github.com/preetoshii/mindful-meet
```

### Support URL / Email
```
https://github.com/preetoshii/mindful-meet/issues
```

---

## Developer Account

### One-Time Registration Fee
```
$5 USD — Required to create a Chrome Web Store developer account.
Pay at: https://chrome.google.com/webstore/devconsole/register
```

### Developer Name
```
[YOU] — Your name or company name as it will appear on the store listing.
```

---

## Pre-Publish Checklist

- [ ] Developer account created ($5 fee paid)
- [ ] `manifest.json` version number is correct
- [ ] Icon files: `icon16.png`, `icon48.png`, `icon128.png` — polished designs
- [ ] 3-5 screenshots at 1280x800 taken
- [ ] Small promo tile (440x280) designed (optional)
- [ ] Short description written (max 132 chars)
- [ ] Detailed description written
- [ ] Privacy disclosures answered
- [ ] Category selected (Productivity)
- [ ] Extension tested on Chrome stable channel
- [ ] ZIP file of extension directory created for upload
- [ ] Submit for review (typically 1-3 business days)

---

## How to Create the ZIP for Upload

```bash
cd /Users/preetoshi/mindful-meet
zip -r mindful-meet.zip . -x "*.DS_Store" "Meet - Studios*" "SPEC.md" "STORE_LISTING.md" "SESSION_LOG.md" ".git/*"
```

This creates `mindful-meetings.zip` excluding the reference HTML file, spec, this template, and git files. Upload this ZIP to the Chrome Web Store Developer Dashboard.
