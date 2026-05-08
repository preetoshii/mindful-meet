/* ============================================================
   Mindful Meetings — Content Script
   ============================================================ */

// --- Default Settings (overridden by chrome.storage.sync) ---
const SETTING_DEFAULTS = {
  intentionsEnabled: true,
  breathworkEnabled: true,
  inhaleMs: 4000,
  holdMs: 3000,
  exhaleMs: 6000,
  breathCount: 2,
  multiStepConfig: null,  // null = simple cycle, object = multi-step (e.g. Wim Hof)
};

const SKIP_ALLOWANCE = 3;
const SKIP_STORAGE_KEY = 'mindful_meetings_skips';
const SESSION_DONE_KEY = 'mindful_meetings_done_';
const INTENTIONS_STORAGE_KEY = 'mindful_meetings_intentions';
const SELECTED_INTENTION_KEY = 'mindful_meetings_selected_';
const SESSION_TIMEOUT_MS = 60 * 60 * 1000; // 1 hour - only suppress prompt if completed within this window

const DEFAULT_INTENTIONS = [
  'Be fully present',
  'Listen deeply',
  'Speak with intention',
  'Stay curious',
  'Hold space for others',
  'Trust my gut',
  'Keep it simple',
];

// --- Motivational Messages ---
const MESSAGES = [
  'Bring your whole self.',
  'Be fully here.',
  'Show up with intention.',
  'Stay grounded, friend.',
  'Be the calm for others.',
];

function getRandomMessage() {
  return MESSAGES[Math.floor(Math.random() * MESSAGES.length)];
}

// --- Settings Loader ---
async function loadSettings() {
  return new Promise((resolve) => {
    try {
      chrome.storage.sync.get(SETTING_DEFAULTS, resolve);
    } catch (e) {
      // Fallback if storage unavailable
      resolve(SETTING_DEFAULTS);
    }
  });
}

// --- Intentions Loader ---
async function loadIntentions() {
  return new Promise((resolve) => {
    const defaults = {
      presets: [...DEFAULT_INTENTIONS],
      custom: [],
      removed: [],
    };
    try {
      chrome.storage.local.get({ [INTENTIONS_STORAGE_KEY]: defaults }, (result) => {
        resolve(result[INTENTIONS_STORAGE_KEY]);
      });
    } catch (e) {
      resolve(defaults);
    }
  });
}

async function saveIntentions(data) {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.set({ [INTENTIONS_STORAGE_KEY]: data }, resolve);
    } catch (e) {
      resolve();
    }
  });
}

// --- Page-type guard ---
// --- Adaptive Theme Detection ---
// Sample the page background after 500ms to detect dark/light mode
// Works with future Meet dark mode, third-party dark mode extensions, etc.
let pageTheme = 'light'; // safe default
setTimeout(() => {
  pageTheme = detectPageTheme();
}, 500);

function detectPageTheme() {
  // Walk up from body to find the first non-transparent background
  let el = document.body;
  while (el) {
    const bg = getComputedStyle(el).backgroundColor;
    const match = bg.match(/[\d.]+/g);
    if (match && match.length >= 3) {
      const [r, g, b] = match.map(Number);
      const a = match.length >= 4 ? parseFloat(match[3]) : 1;
      if (a > 0.5) {
        const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
        return luminance < 128 ? 'dark' : 'light';
      }
    }
    el = el.parentElement;
  }
  return 'light';
}

const meetingMatch = location.href.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/);
const meetingCode = meetingMatch ? meetingMatch[1] : null;

if (!meetingCode) {
  // Not a meeting lobby
} else if (isSessionStillValid(meetingCode)) {
  // Already done for this meeting within the time window — also check if we need floating intention
  try {
    const savedIntentions = JSON.parse(localStorage.getItem(SELECTED_INTENTION_KEY + meetingCode) || sessionStorage.getItem(SELECTED_INTENTION_KEY + meetingCode) || 'null');
    if (savedIntentions && savedIntentions.length > 0) {
      pollForMeeting(savedIntentions);
    }
  } catch (e) { /* ignore parse errors */ }
  // Offer a subtle "Mindful Join" re-trigger link below the real Join button
  addMindfulRetrigger();
} else {
  loadSettings().then(settings => {
    if (!settings.intentionsEnabled && !settings.breathworkEnabled) {
      // Both disabled — don't activate
      return;
    }
    init(settings);
  });
}

// ============================================================
// INIT
// ============================================================
function init(settings) {
  const joinBtn = findJoinButton();
  if (joinBtn) {
    swapButton(joinBtn, settings);
    return;
  }

  let timeoutId;
  const observer = new MutationObserver(() => {
    const btn = findJoinButton();
    if (btn && !btn.dataset.mindfulSwapped) {
      swapButton(btn, settings);
      observer.disconnect();
      clearTimeout(timeoutId);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  timeoutId = setTimeout(() => {
    observer.disconnect();
  }, 30000);
}

// ============================================================
// MINDFUL JOIN RE-TRIGGER (after session already completed)
// ============================================================
function addMindfulRetrigger() {
  function createLink(joinBtn) {
    const link = document.createElement('button');
    link.className = 'mindful-retrigger-link';
    link.textContent = 'Mindful Join';
    link.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      loadSettings().then(settings => {
        if (!settings.intentionsEnabled && !settings.breathworkEnabled) return;
        launchOverlay(joinBtn, null, null, null, settings);
      });
    });
    return link;
  }

  function ensureLink() {
    // Already in the DOM? Nothing to do.
    if (document.querySelector('.mindful-retrigger-link')) return;
    const joinBtn = findJoinButton();
    if (!joinBtn) return;
    const link = createLink(joinBtn);
    joinBtn.parentElement.insertBefore(link, joinBtn.nextSibling);
  }

  // Try immediately
  ensureLink();

  // Meet's Wiz framework re-renders the button area during load,
  // which destroys our link. Keep watching and re-insert if needed.
  let debounceTimer = null;
  const observer = new MutationObserver(() => {
    if (debounceTimer) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      ensureLink();
    }, 200);
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Stop watching after 30s — Meet should be stable by then
  setTimeout(() => observer.disconnect(), 30000);
}

// ============================================================
// FIND JOIN BUTTON
// ============================================================
function findJoinButton() {
  return findByText() || findByJslog() || findByPromoAnchor() || findByClassPrefix();
}

function findByText() {
  const JOIN_TEXTS = ['join now', 'ask to join', 'join anyway'];
  const buttons = document.querySelectorAll('button');
  for (const btn of buttons) {
    if (btn.dataset.mindfulSwapped) continue;
    const spans = btn.querySelectorAll('span');
    for (const span of spans) {
      const text = span.textContent.trim().toLowerCase();
      if (JOIN_TEXTS.includes(text)) return btn;
    }
  }
  return null;
}

function findByJslog() {
  return document.querySelector('button[jslog^="229881"]');
}

function findByPromoAnchor() {
  return document.querySelector('button[data-promo-anchor-id="w5gBed"]');
}

function findByClassPrefix() {
  const btn = document.querySelector('button[class*="UywwFc-LgbsSe"]');
  if (btn) {
    const span = btn.querySelector('span');
    if (span && /join/i.test(span.textContent)) return btn;
  }
  return null;
}

// ============================================================
// BUTTON SWAP
// ============================================================
function swapButton(originalBtn, settings) {
  originalBtn.dataset.mindfulSwapped = 'true';

  const JOIN_TEXTS_LOWER = ['join now', 'ask to join', 'join anyway'];
  const allSpans = originalBtn.querySelectorAll('span');
  const textSpan = Array.from(allSpans).find(s =>
    JOIN_TEXTS_LOWER.includes(s.textContent.trim().toLowerCase())
  );

  if (textSpan) textSpan.style.visibility = 'hidden';

  const overlayLabel = document.createElement('span');
  overlayLabel.textContent = 'Mindful Join';
  overlayLabel.className = 'mindful-btn-label';
  originalBtn.style.position = 'relative';
  originalBtn.appendChild(overlayLabel);

  // Compute hint text based on enabled features
  const hintText = computeHintText(settings);
  const hint = document.createElement('div');
  hint.className = 'mindful-swap-hint';
  hint.textContent = hintText;
  originalBtn.parentElement.insertBefore(hint, originalBtn.nextSibling);

  function interceptClick(e) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    launchOverlay(originalBtn, textSpan, hint, interceptClick, settings);
  }

  originalBtn.addEventListener('click', interceptClick, true);
}

function computeHintText(settings) {
  if (settings.breathworkEnabled) {
    const holdMs = settings.holdMs || 0;
    const cycleMs = settings.inhaleMs + holdMs + settings.exhaleMs + holdMs;
    const totalMs = cycleMs * settings.breathCount;
    const intentionTime = settings.intentionsEnabled ? 10000 : 0;
    return `~${Math.round((totalMs + intentionTime) / 1000)} sec`;
  }
  return '';
}

// ============================================================
// OVERLAY CONTROLLER
// ============================================================
function launchOverlay(originalBtn, textSpan, hintEl, interceptFn, settings) {
  const overlay = document.createElement('div');
  overlay.id = 'mindful-overlay';
  overlay.setAttribute('data-theme', pageTheme);

  let _completed = false;
  let _selectedIntentions = null; // array of selected intentions

  // Back button
  const backBtn = document.createElement('button');
  backBtn.className = 'mindful-back-btn';
  backBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg> Back';
  backBtn.addEventListener('click', () => {
    backBtn.style.opacity = '0';
    backBtn.style.transition = 'opacity 0.3s ease';
    const contentEl = overlay.querySelector('.mindful-step.visible');
    if (contentEl) contentEl.classList.remove('visible');

    setTimeout(() => {
      overlay.classList.remove('bg-visible');
      setTimeout(() => {
        overlay.remove();
        if (_completed) {
          restoreOriginalButton(originalBtn, textSpan, hintEl, interceptFn);
        }
      }, 350);
    }, 400);
  });
  overlay.appendChild(backBtn);

  // Settings button (top-right of overlay) — Lucide "Settings" icon
  const gearBtn = document.createElement('button');
  gearBtn.className = 'mindful-settings-btn';
  gearBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>';
  gearBtn.title = 'Mindful Meet settings';
  gearBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    chrome.runtime.sendMessage({ action: 'openSidePanel' });
  });
  overlay.appendChild(gearBtn);

  document.body.appendChild(overlay);

  // Stage 1: fade in white bg (double-rAF ensures opacity:0 is painted first)
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      overlay.classList.add('bg-visible');
    });
  });

  // Stage 2: determine first step and show it after bg is solid
  setTimeout(() => {
    if (settings.intentionsEnabled) {
      showIntentionsStep(overlay, settings, (intentions) => {
        _selectedIntentions = intentions;
        setTimeout(() => {
          if (settings.breathworkEnabled) {
            showBreathworkStep(overlay, settings, originalBtn, textSpan, hintEl, interceptFn, _selectedIntentions, (completed) => { _completed = completed; });
          } else {
            // No breathwork — join directly from intentions
            _completed = true;
            markSessionDone(_selectedIntentions);
            restoreOriginalButton(originalBtn, textSpan, hintEl, interceptFn);
            clickRealJoinButton(originalBtn);
            if (_selectedIntentions && _selectedIntentions.length > 0) pollForMeeting(_selectedIntentions);
            setTimeout(() => overlay.remove(), 500);
          }
        }, 450);
      });
    } else if (settings.breathworkEnabled) {
      showBreathworkStep(overlay, settings, originalBtn, textSpan, hintEl, interceptFn, null, (completed) => { _completed = completed; });
    }
  }, 400);
}

// ============================================================
// STEP 1: INTENTIONS
// ============================================================
async function showIntentionsStep(overlay, settings, onNext) {
  const intentionsData = await loadIntentions();

  const step = document.createElement('div');
  step.className = 'mindful-step';

  const title = document.createElement('div');
  title.className = 'intentions-title';
  title.textContent = 'Any intentions?';

  const pillsContainer = document.createElement('div');
  pillsContainer.className = 'intentions-pills';

  const selected = new Set();

  // Get visible intentions (presets not removed + custom)
  function getVisibleIntentions() {
    const presets = intentionsData.presets.filter(p => !intentionsData.removed.includes(p));
    return [...presets, ...intentionsData.custom];
  }

  function createPill(text) {
    const pill = document.createElement('button');
    pill.className = 'intention-pill' + (selected.has(text) ? ' selected' : '');
    pill.dataset.intention = text;
    pill.textContent = text;

    // X button
    const xBtn = document.createElement('span');
    xBtn.className = 'intention-pill-x';
    xBtn.textContent = '\u00d7';
    xBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (intentionsData.presets.includes(text)) {
        intentionsData.removed.push(text);
      } else {
        intentionsData.custom = intentionsData.custom.filter(c => c !== text);
      }
      selected.delete(text);
      await saveIntentions(intentionsData);

      // Lock container height + clip overflow so reflow jank is hidden
      const containerH = pillsContainer.offsetHeight;
      pillsContainer.style.height = containerH + 'px';
      pillsContainer.style.overflow = 'hidden';

      // Freeze pill width for collapse
      const w = pill.offsetWidth;
      pill.style.width = w + 'px';
      pill.style.overflow = 'hidden';
      pill.offsetHeight; // force reflow

      // Step 1: Fade out fast (pill becomes invisible)
      pill.style.transition = 'opacity 0.12s ease';
      pill.style.opacity = '0';

      setTimeout(() => {
        // Step 2: Collapse width (pill is already invisible — no visible squish)
        pill.style.transition = 'width 0.25s ease, padding 0.25s ease, margin 0.25s ease, border-width 0.25s ease';
        pill.style.width = '0';
        pill.style.padding = '0';
        pill.style.margin = '0';
        pill.style.borderWidth = '0';

        setTimeout(() => {
          pill.remove();
          // Step 3: Smoothly transition container to new natural height
          const newH = pillsContainer.scrollHeight;
          pillsContainer.style.transition = 'height 0.25s ease';
          pillsContainer.style.height = newH + 'px';
          setTimeout(() => {
            pillsContainer.style.height = '';
            pillsContainer.style.overflow = '';
            pillsContainer.style.transition = '';
          }, 250);
        }, 250);
      }, 120);
      updateResetVisibility();
    });
    pill.appendChild(xBtn);

    // Selection toggle — just flip the class, no re-render
    pill.addEventListener('click', () => {
      if (selected.has(text)) {
        selected.delete(text);
        pill.classList.remove('selected');
      } else {
        selected.add(text);
        pill.classList.add('selected');
      }
    });

    return pill;
  }

  function createAddPill() {
    const addPill = document.createElement('button');
    addPill.className = 'intention-pill add-pill';
    addPill.textContent = '+ Add';
    addPill.addEventListener('click', () => {
      addPill.remove();
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'intention-add-input';
      input.placeholder = 'Type your intention...';
      input.maxLength = 50;
      pillsContainer.appendChild(input);
      input.focus();

      let committed = false;
      async function commitAdd() {
        if (committed) return;
        committed = true;
        const val = input.value.trim();
        input.remove();
        if (val && !intentionsData.custom.includes(val)) {
          intentionsData.custom.push(val);
          selected.add(val);
          await saveIntentions(intentionsData);
          // Insert just the new pill (with entrance animation) before the + Add button
          const newPill = createPill(val);
          newPill.classList.add('pill-enter');
          pillsContainer.insertBefore(newPill, pillsContainer.lastElementChild || null);
        }
        // Re-add the "+ Add" button if it's gone
        if (!pillsContainer.querySelector('.add-pill')) {
          pillsContainer.appendChild(createAddPill());
        }
      }

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') commitAdd();
        if (e.key === 'Escape') { input.remove(); pillsContainer.appendChild(createAddPill()); }
      });
      input.addEventListener('blur', commitAdd);
    });
    return addPill;
  }

  function renderPills() {
    pillsContainer.innerHTML = '';
    const visible = getVisibleIntentions();
    visible.forEach(text => {
      pillsContainer.appendChild(createPill(text));
    });
    pillsContainer.appendChild(createAddPill());
  }

  // Reset defaults link
  const resetLink = document.createElement('button');
  resetLink.className = 'intentions-reset';
  resetLink.textContent = 'Reset to default';
  resetLink.addEventListener('click', async () => {
    intentionsData.removed = [];
    await saveIntentions(intentionsData);
    renderPills();
    updateResetVisibility();
  });

  function updateResetVisibility() {
    if (intentionsData.removed.length > 0) {
      resetLink.classList.add('visible');
    } else {
      resetLink.classList.remove('visible');
    }
  }

  // Next button
  const nextBtn = document.createElement('button');
  nextBtn.className = 'mindful-primary-btn';
  nextBtn.textContent = settings.breathworkEnabled ? 'Next' : 'Join';
  nextBtn.addEventListener('click', () => {
    // Fade out this step
    step.classList.remove('visible');
    setTimeout(() => {
      step.remove();
      onNext([...selected]); // convert Set to array
    }, 400);
  });

  step.appendChild(title);
  step.appendChild(pillsContainer);
  step.appendChild(resetLink);
  step.appendChild(nextBtn);
  overlay.appendChild(step);

  renderPills();
  updateResetVisibility();

  // Fade in (double-rAF ensures browser paints opacity:0 first)
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      step.classList.add('visible');
    });
  });
}

// ============================================================
// STEP 2: BREATHWORK
// ============================================================
function showBreathworkStep(overlay, settings, originalBtn, textSpan, hintEl, interceptFn, selectedIntentions, onCompleteCb) {
  const step = document.createElement('div');
  step.className = 'mindful-step';

  // Circle
  const circleContainer = document.createElement('div');
  circleContainer.className = 'breathe-circle-container';
  const circle = document.createElement('div');
  circle.className = 'breathe-circle';
  const phaseLabel = document.createElement('div');
  phaseLabel.className = 'breathe-phase-label';
  circleContainer.appendChild(circle);
  circleContainer.appendChild(phaseLabel);

  // Join wrapper + button
  const joinWrapper = document.createElement('div');
  joinWrapper.className = 'breathe-join-wrapper';
  const joinBtn = document.createElement('button');
  joinBtn.className = 'breathe-join-btn';
  joinBtn.textContent = 'Join';
  joinBtn.disabled = true;
  joinWrapper.appendChild(joinBtn);

  // Skip button
  let skipsLeft = parseInt(localStorage.getItem(SKIP_STORAGE_KEY) ?? SKIP_ALLOWANCE, 10);
  const skipBtn = document.createElement('button');
  skipBtn.className = 'mindful-skip-btn';
  if (skipsLeft > 0) {
    skipBtn.textContent = `Skip (${skipsLeft} left)`;
    skipBtn.disabled = false;
    skipBtn.classList.remove('depleted');
  } else {
    skipBtn.textContent = 'Skips refilled next session';
    skipBtn.disabled = true;
    skipBtn.classList.add('depleted');
  }
  skipBtn.addEventListener('click', () => {
    if (skipsLeft <= 0) return;
    skipsLeft--;
    localStorage.setItem(SKIP_STORAGE_KEY, skipsLeft.toString());
    markSessionDone(selectedIntentions);
    restoreOriginalButton(originalBtn, textSpan, hintEl, interceptFn);
    clickRealJoinButton(originalBtn);
    if (selectedIntentions) pollForMeeting(selectedIntentions);
    setTimeout(() => overlay.remove(), 500);
  });

  // Message
  const messageEl = document.createElement('div');
  messageEl.className = 'mindful-message';

  step.appendChild(circleContainer);
  step.appendChild(joinWrapper);
  step.appendChild(skipBtn);
  step.appendChild(messageEl);
  overlay.appendChild(step);

  // Create arc progress overlay for multi-step presets (e.g. Wim Hof)
  let arcEl = null;
  if (settings.multiStepConfig && settings.multiStepConfig.multiStep) {
    arcEl = document.createElement('div');
    arcEl.className = 'breathe-arc-progress';
    circleContainer.appendChild(arcEl);
    // Hide the default border — the arc ring replaces it
    circle.style.borderColor = 'transparent';
  }

  // Delay fade-in so the circle appears right as breathing starts (no empty circle gap)
  setTimeout(() => {
    requestAnimationFrame(() => {
      step.classList.add('visible');
    });
    // Start breathing right as the step becomes visible
    setTimeout(() => {
      startBreathing({
        circle, phaseLabel, joinWrapper, joinBtn, overlay,
        originalBtn, textSpan, hintEl, interceptFn,
        messageEl, skipBtn, selectedIntentions, settings,
        _arcEl: arcEl,
        onComplete: () => {
          onCompleteCb(true);
        },
      });
    }, 200);
  }, 800);
}

// ============================================================
// STEP 3: JOIN READY (when no breathwork, just intentions)
// ============================================================
function showJoinReadyStep(overlay, originalBtn, textSpan, hintEl, interceptFn, selectedIntentions, onCompleteCb) {
  const step = document.createElement('div');
  step.className = 'mindful-step';

  const messageEl = document.createElement('div');
  messageEl.className = 'mindful-message visible';
  messageEl.textContent = getRandomMessage();

  const joinWrapper = document.createElement('div');
  joinWrapper.className = 'breathe-join-wrapper';
  joinWrapper.style.background = '#1a73e8'; // fully filled
  const joinBtn = document.createElement('button');
  joinBtn.className = 'breathe-join-btn enabled';
  joinBtn.textContent = 'Join';
  joinBtn.disabled = false;
  joinWrapper.appendChild(joinBtn);

  joinBtn.addEventListener('click', () => {
    onCompleteCb();
    restoreOriginalButton(originalBtn, textSpan, hintEl, interceptFn);
    clickRealJoinButton(originalBtn);
    if (selectedIntentions) pollForMeeting(selectedIntentions);
    setTimeout(() => overlay.remove(), 500);
  });

  step.appendChild(messageEl);
  step.appendChild(joinWrapper);
  overlay.appendChild(step);

  requestAnimationFrame(() => {
    step.classList.add('visible');
  });
}

// ============================================================
// BREATHING ENGINE
// ============================================================
function startBreathing(ctx) {
  const { settings } = ctx;

  // Route to multi-step engine if configured (e.g. Wim Hof)
  if (settings.multiStepConfig && settings.multiStepConfig.multiStep) {
    startMultiStepBreathing(ctx);
    return;
  }

  // Simple single-cycle breathing engine
  const {
    circle, phaseLabel, joinWrapper, joinBtn,
    overlay, originalBtn, textSpan, hintEl,
    interceptFn, messageEl, skipBtn, selectedIntentions,
    onComplete,
  } = ctx;

  const { inhaleMs, exhaleMs, breathCount } = settings;
  const holdMs = settings.holdMs || 0;
  const showHoldText = holdMs > 1000;
  const fadeMs = computeFadeMs(inhaleMs, holdMs, exhaleMs);
  const FADE_LEAD = fadeMs; // pre-lead matches fade duration

  let currentBreath = 0;
  let completed = false;
  const TOTAL_STEPS = breathCount * 2;
  let currentStep = 0;

  function runBreath() {
    currentBreath++;

    // INHALE — expand (lungs filling)
    setPhase(phaseLabel, 'Inhale', fadeMs);
    circle.style.transition = `transform ${inhaleMs}ms ease-in-out`;
    circle.style.transform = 'scale(1)';

    if (!completed) {
      const prev = currentStep / TOTAL_STEPS;
      currentStep++;
      const next = currentStep / TOTAL_STEPS;
      animateProgressRing(joinWrapper, prev, next, inhaleMs);
    }

    setTimeout(() => {
      // HOLD 1 (after inhale)
      if (showHoldText) setPhase(phaseLabel, 'Hold', fadeMs);

      // Pre-fade: start "Exhale" text early
      if (holdMs > FADE_LEAD) {
        setTimeout(() => setPhase(phaseLabel, 'Exhale', fadeMs), holdMs - FADE_LEAD);
      }

      setTimeout(() => {
        // EXHALE — contract (lungs emptying)
        if (holdMs <= FADE_LEAD) setPhase(phaseLabel, 'Exhale', fadeMs);
        circle.style.transition = `transform ${exhaleMs}ms ease-in-out`;
        circle.style.transform = 'scale(0.6)';

        if (currentBreath >= breathCount && skipBtn) {
          skipBtn.style.opacity = '0';
          skipBtn.style.pointerEvents = 'none';
        }

        if (!completed) {
          const prev = currentStep / TOTAL_STEPS;
          currentStep++;
          const next = currentStep / TOTAL_STEPS;
          animateProgressRing(joinWrapper, prev, next, exhaleMs);
        }

        setTimeout(() => {
          // HOLD 2 (after exhale)
          if (showHoldText) setPhase(phaseLabel, 'Hold', fadeMs);

          if (currentBreath >= breathCount && !completed) {
            completed = true;
            onBreathingComplete(ctx);
          }

          // Pre-fade: start "Inhale" text early
          if (holdMs > FADE_LEAD) {
            setTimeout(() => setPhase(phaseLabel, 'Inhale', fadeMs), holdMs - FADE_LEAD);
          }

          setTimeout(() => {
            runBreath();
          }, holdMs);
        }, exhaleMs);
      }, holdMs);
    }, inhaleMs);
  }

  runBreath();
}

function animateProgressRing(wrapperEl, fromProgress, toProgress, durationMs) {
  const fillColor = '#1a73e8';
  const trackColor = '#dadce0';
  const startTime = performance.now();

  function easeOut(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function frame(now) {
    const elapsed = now - startTime;
    const rawT = Math.min(elapsed / durationMs, 1);
    const t = easeOut(rawT);
    const progress = fromProgress + (toProgress - fromProgress) * t;
    const degrees = Math.round(progress * 360);
    wrapperEl.style.background = `conic-gradient(from 0deg, ${fillColor} ${degrees}deg, ${trackColor} ${degrees}deg)`;
    if (rawT < 1) requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

// ============================================================
// MULTI-STEP BREATHING ENGINE (e.g. Wim Hof)
// ============================================================
function startMultiStepBreathing(ctx) {
  const {
    circle, phaseLabel, joinWrapper, joinBtn,
    overlay, originalBtn, textSpan, hintEl,
    interceptFn, messageEl, skipBtn, selectedIntentions, settings,
    onComplete,
  } = ctx;

  const config = settings.multiStepConfig;
  // Use saved overrides for breaths/rounds, fallback to config defaults
  const rounds = settings.wimHofRounds || config.defaultRounds || 1;
  const steps = config.steps.map(s => ({...s})); // clone so we can mutate
  // Override first cycle step count with user's breaths-per-round setting
  const firstCycle = steps.find(s => s.type === 'cycle');
  if (firstCycle) {
    firstCycle.count = settings.wimHofBreaths || config.defaultBreaths || 10;
  }

  // Calculate total progress steps for the ring
  let totalProgressSteps = 0;
  for (const step of steps) {
    if (step.type === 'cycle') totalProgressSteps += step.count * 2;
    else totalProgressSteps += 1;
  }
  totalProgressSteps *= rounds;
  let currentProgressStep = 0;

  function advanceProgress(durationMs) {
    if (completed) return; // stop advancing after required rounds
    const prev = currentProgressStep / totalProgressSteps;
    currentProgressStep++;
    const next = Math.min(currentProgressStep / totalProgressSteps, 1);
    animateProgressRing(joinWrapper, prev, next, durationMs);
  }

  let currentRound = 0;
  let completed = false;

  function runRound() {
    currentRound++;

    // Unlock join after required rounds, but keep looping
    if (currentRound > rounds && !completed) {
      completed = true;
      onBreathingComplete(ctx);
    }

    // Reset circle border progress for this round
    updateArcProgress(ctx, 0);

    setTimeout(() => runStepSequence(0), 300);
  }

  function runStepSequence(stepIdx) {
    if (stepIdx >= steps.length) {
      // Round complete — next round
      runRound();
      return;
    }

    const step = steps[stepIdx];

    if (step.type === 'cycle') {
      runCycleStep(step, 0, () => runStepSequence(stepIdx + 1));
    } else if (step.type === 'hold') {
      runHoldStep(step, () => runStepSequence(stepIdx + 1));
    }
  }

  function runCycleStep(step, breathIdx, onDone) {
    if (breathIdx >= step.count) {
      onDone();
      return;
    }

    const isFinalBreath = (breathIdx === step.count - 1);
    // Final breath gets a longer, more dramatic inhale
    const inhaleMs = isFinalBreath ? Math.max(step.inhale * 1000, 3000) : step.inhale * 1000;
    const exhaleMs = step.exhale * 1000;
    const holdMs = (step.hold || 0) * 1000;
    const showHold = holdMs > 1000;
    const stepFadeMs = computeFadeMs(inhaleMs, holdMs, exhaleMs);

    // Labels — final breath gets special text
    const inhaleText = isFinalBreath ? 'Final breath in' : (step.inhaleLabel || 'Inhale');
    const exhaleText = isFinalBreath ? 'Let go and hold' : (step.exhaleLabel || 'Exhale');

    // INHALE — expand
    setPhase(phaseLabel, inhaleText, stepFadeMs);
    circle.style.transition = `transform ${inhaleMs}ms ease-in-out`;
    circle.style.transform = 'scale(1)';
    advanceProgress(inhaleMs);

    // Update circle border progress
    updateArcProgress(ctx, (breathIdx + 0.5) / step.count);

    setTimeout(() => {
      // HOLD after inhale
      if (showHold) setPhase(phaseLabel, 'Hold', stepFadeMs);

      setTimeout(() => {
        // EXHALE — contract
        if (exhaleMs > 0) {
          setPhase(phaseLabel, exhaleText, stepFadeMs);
          circle.style.transition = `transform ${exhaleMs}ms ease-in-out`;
          circle.style.transform = 'scale(0.6)';
          advanceProgress(exhaleMs);
        }

        // Update border progress after exhale
        updateArcProgress(ctx, (breathIdx + 1) / step.count);

        const exhaleWait = exhaleMs || 100;
        setTimeout(() => {
          // HOLD after exhale
          if (showHold) setPhase(phaseLabel, 'Hold', stepFadeMs);

          setTimeout(() => {
            // Fade out skip near the end
            if (currentRound >= rounds && breathIdx >= step.count - 2 && skipBtn) {
              skipBtn.style.opacity = '0';
              skipBtn.style.pointerEvents = 'none';
            }
            runCycleStep(step, breathIdx + 1, onDone);
          }, holdMs);
        }, exhaleWait);
      }, holdMs);
    }, inhaleMs);
  }

  function runHoldStep(step, onDone) {
    advanceProgress(1000);

    if (step.mode === 'manual') {
      // Manual hold — show timer inside the circle
      setPhase(phaseLabel, '');
      circle.style.transition = 'transform 0.5s ease-out';
      circle.style.transform = 'scale(0.5)';

      // Show hold prompt inside the phase label area (inside the circle)
      const tapHint = document.createElement('div');
      tapHint.className = 'mindful-tap-hint';
      tapHint.innerHTML = '<div class="tap-timer">0:00</div><div class="tap-prompt">Tap when ready to release</div>';
      // Place inside the circle container
      const circleContainer = circle.parentElement;
      if (circleContainer) circleContainer.appendChild(tapHint);
      requestAnimationFrame(() => tapHint.classList.add('visible'));

      // Timer display
      let elapsed = 0;
      const timerEl = tapHint.querySelector('.tap-timer');
      const timerInterval = setInterval(() => {
        elapsed++;
        const mins = Math.floor(elapsed / 60);
        const secs = elapsed % 60;
        if (timerEl) timerEl.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
      }, 1000);

      function release() {
        clearInterval(timerInterval);
        tapHint.classList.remove('visible');
        setTimeout(() => tapHint.remove(), 500);
        overlay.removeEventListener('click', releaseHandler);
        onDone();
      }

      function releaseHandler(e) {
        // Don't trigger on button clicks
        if (e.target.closest('button')) return;
        release();
      }

      overlay.addEventListener('click', releaseHandler);
    } else {
      // Timed hold
      const duration = (step.duration || 5) * 1000;
      setPhase(phaseLabel, step.label || 'Hold');
      circle.style.transition = 'none';

      setTimeout(onDone, duration);
    }
  }

  // Kick off
  runRound();
}

function updateArcProgress(ctx, progress) {
  if (!ctx._arcEl) return;
  const deg = Math.round(Math.min(progress, 1) * 360);
  if (deg === 0) {
    ctx._arcEl.style.background = 'transparent';
  } else {
    // Conic gradient acts as the "filled" border portion
    ctx._arcEl.style.background = `conic-gradient(from 0deg, #1a73e8 ${deg}deg, transparent ${deg}deg)`;
  }
}

function setPhase(labelEl, text, fadeMs) {
  // Proportional fade: defaults to 750ms, but scales down for fast breaths
  const fd = fadeMs !== undefined ? fadeMs : 750;
  labelEl.style.transition = `opacity ${fd}ms ease`;
  labelEl.classList.add('fading');
  setTimeout(() => {
    labelEl.textContent = text;
    labelEl.classList.remove('fading');
  }, fd);
}

// Compute a good fade duration from the shortest phase in a cycle
function computeFadeMs(inhaleMs, holdMs, exhaleMs) {
  const shortest = Math.min(inhaleMs || 9999, exhaleMs || 9999, holdMs > 0 ? holdMs : 9999);
  // ~20% of shortest phase, clamped 200–750ms
  return Math.max(200, Math.min(750, Math.round(shortest * 0.2)));
}

function onBreathingComplete(ctx) {
  const {
    joinBtn, overlay, originalBtn, textSpan, hintEl,
    interceptFn, messageEl, selectedIntentions, onComplete,
  } = ctx;

  if (onComplete) onComplete();

  // Refill skips
  localStorage.setItem(SKIP_STORAGE_KEY, SKIP_ALLOWANCE.toString());

  // Mark session done
  markSessionDone(selectedIntentions);

  // Show motivational message only if no intentions were selected
  const hasIntentions = selectedIntentions && selectedIntentions.length > 0;
  if (!hasIntentions) {
    messageEl.textContent = getRandomMessage();
    messageEl.classList.add('visible');
  }

  // Enable join
  joinBtn.disabled = false;
  joinBtn.classList.add('enabled');

  joinBtn.addEventListener('click', () => {
    restoreOriginalButton(originalBtn, textSpan, hintEl, interceptFn);
    clickRealJoinButton(originalBtn);
    if (selectedIntentions) pollForMeeting(selectedIntentions);
    setTimeout(() => overlay.remove(), 500);
  });
}

// ============================================================
// IN-MEETING FLOATING INTENTION
// ============================================================
function pollForMeeting(intentions) {
  if (!intentions || intentions.length === 0) return;
  const poll = setInterval(() => {
    const leaveBtn = document.querySelector('button[aria-label="Leave call"]');
    if (leaveBtn) {
      clearInterval(poll);
      showFloatingIntentions(intentions);
      watchForMeetingEnd();
    }
  }, 500);
  setTimeout(() => clearInterval(poll), 30000);
}

function showFloatingIntentions(intentions) {
  if (document.getElementById('mindful-floating-intention')) return;
  if (!intentions || intentions.length === 0) return;

  const el = document.createElement('div');
  el.id = 'mindful-floating-intention';
  // Leaf icon (Lucide)
  const lotusImg = document.createElement('img');
  lotusImg.src = chrome.runtime.getURL('lotusicon.png');
  lotusImg.style.cssText = 'width: 14px; height: 14px; opacity: 0.7; object-fit: contain;';
  el.appendChild(lotusImg);
  const textNode = document.createElement('span');
  textNode.textContent = intentions[0];
  el.appendChild(textNode);
  document.body.appendChild(el);

  requestAnimationFrame(() => {
    el.classList.add('visible');
  });

  // Cycle through intentions every 30s if multiple
  if (intentions.length > 1) {
    let idx = 0;
    setInterval(() => {
      el.classList.remove('visible');
      setTimeout(() => {
        idx = (idx + 1) % intentions.length;
        const textSpan = el.querySelector('span');
        if (textSpan) textSpan.textContent = intentions[idx];
        el.classList.add('visible');
      }, 1000);
    }, 30000);
  }
}

function watchForMeetingEnd() {
  const poll = setInterval(() => {
    const leaveBtn = document.querySelector('button[aria-label="Leave call"]');
    if (!leaveBtn) {
      clearInterval(poll);
      const el = document.getElementById('mindful-floating-intention');
      if (el) {
        el.classList.remove('visible');
        setTimeout(() => el.remove(), 1000);
      }
    }
  }, 1000);
}

// ============================================================
// HELPERS
// ============================================================
function isSessionStillValid(meetingCode) {
  // Check localStorage first (new format), then sessionStorage (old format) for migration
  let doneValue = localStorage.getItem(SESSION_DONE_KEY + meetingCode);
  if (!doneValue) {
    doneValue = sessionStorage.getItem(SESSION_DONE_KEY + meetingCode);
    // If found in sessionStorage, migrate to localStorage
    if (doneValue) {
      sessionStorage.removeItem(SESSION_DONE_KEY + meetingCode);
    }
  }
  
  if (!doneValue) return false;
  
  // Check if it's the old format (just 'true') or new format (timestamp)
  if (doneValue === 'true') {
    // Old format - treat as expired so it gets reset to new format
    return false;
  }
  
  // New format - parse timestamp and check if within time window
  const timestamp = parseInt(doneValue, 10);
  if (isNaN(timestamp)) return false;
  
  const now = Date.now();
  const elapsed = now - timestamp;
  return elapsed < SESSION_TIMEOUT_MS;
}

function markSessionDone(selectedIntentions) {
  if (meetingCode) {
    // Store timestamp in localStorage (persists across sessions) for time-based expiration
    const timestamp = Date.now().toString();
    localStorage.setItem(SESSION_DONE_KEY + meetingCode, timestamp);
    // Also clear any old sessionStorage entry
    sessionStorage.removeItem(SESSION_DONE_KEY + meetingCode);
    
    if (selectedIntentions && selectedIntentions.length > 0) {
      // Store intentions in localStorage so they persist across sessions too
      localStorage.setItem(SELECTED_INTENTION_KEY + meetingCode, JSON.stringify(selectedIntentions));
      // Clear old sessionStorage entry
      sessionStorage.removeItem(SELECTED_INTENTION_KEY + meetingCode);
    }
  }
}

function restoreOriginalButton(originalBtn, textSpan, hintEl, interceptFn) {
  if (textSpan) textSpan.style.visibility = '';
  const ourLabel = originalBtn.querySelector('.mindful-btn-label');
  if (ourLabel) ourLabel.remove();
  if (hintEl) hintEl.remove();
  originalBtn.removeEventListener('click', interceptFn, true);
}

function clickRealJoinButton(btn) {
  try {
    btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
    btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  } catch (e) {
    btn.click();
  }
}
