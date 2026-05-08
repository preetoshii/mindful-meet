// ============================================================
// Mindful Meetings — Popup Settings
// ============================================================

// Notify background that the side panel is open/closed (for toggle)
chrome.runtime.sendMessage({ action: 'sidePanelOpened' });
window.addEventListener('beforeunload', () => {
  chrome.runtime.sendMessage({ action: 'sidePanelClosed' });
});

// Per-cycle duration = inhale + hold + exhale + hold (after exhale). Totals target ~40s or less.
const PRESETS = {
  calm:     { inhale: 4, hold: 3, exhale: 6, breaths: 2 },   // 16s × 2 = 32s
  focus:    { inhale: 4, hold: 4, exhale: 4, breaths: 2 },   // 16s × 2 = 32s
  energize: { inhale: 3, hold: 0, exhale: 3, breaths: 6 },   // 6s × 6 = 36s
  deep:     { inhale: 4, hold: 7, exhale: 8, breaths: 1 },    // 26s × 1 = 26s (one full 4-7-8-style cycle)
  wimhof:   {
    multiStep: true,
    description: 'Power breaths, breath hold, recovery.',
    defaultBreaths: 10,
    defaultRounds: 1,
    steps: [
      { type: 'cycle', inhale: 2, hold: 0, exhale: 1, count: 10, inhaleLabel: 'Fully in', exhaleLabel: 'Let go' },
      { type: 'hold', label: 'Hold empty', mode: 'manual' },
      { type: 'cycle', inhale: 4, hold: 0, exhale: 0, count: 1, inhaleLabel: 'Deep breath in' },
      { type: 'hold', label: 'Hold full', duration: 15 },
    ],
  },
};

const DEFAULTS = {
  intentionsEnabled: true,
  breathworkEnabled: true,
  inhaleMs: 4000,
  holdMs: 3000,
  exhaleMs: 6000,
  breathCount: 2,
  activePreset: 'calm',
};

let els = {};
let currentPreset = 'calm';
let breathsCount = 2;
let wimHofBreaths = 10;
let wimHofRounds = 1;
let previewTimeout = null;
let themeOverride = null; // null = system, 'light' or 'dark' = manual

document.addEventListener('DOMContentLoaded', () => {
  els = {
    intentions: document.getElementById('toggle-intentions'),
    breathwork: document.getElementById('toggle-breathwork'),
    inhale:  document.getElementById('cfg-inhale'),
    hold:    document.getElementById('cfg-hold'),
    exhale:  document.getElementById('cfg-exhale'),
    breathsMinus: document.getElementById('breaths-minus'),
    breathsPlus:  document.getElementById('breaths-plus'),
    config:  document.getElementById('breathing-config'),
    valInhale:  document.getElementById('val-inhale'),
    valHold:    document.getElementById('val-hold'),
    valExhale:  document.getElementById('val-exhale'),
    valBreaths: document.getElementById('val-breaths'),
    duration:   document.getElementById('duration-row'),
    previewCircle: document.getElementById('preview-circle'),
    previewPhase:  document.getElementById('preview-phase'),
    previewArea:   document.getElementById('preview-area'),
    presetDescription: document.getElementById('preset-description'),
    timingLabel: document.getElementById('timing-label'),
    breathsSectionSimple: document.getElementById('breaths-section-simple'),
    wimhofConfig: document.getElementById('wimhof-config'),
    whBreathsMinus: document.getElementById('wh-breaths-minus'),
    whBreathsPlus:  document.getElementById('wh-breaths-plus'),
    whValBreaths:   document.getElementById('wh-val-breaths'),
    whRoundsMinus:  document.getElementById('wh-rounds-minus'),
    whRoundsPlus:   document.getElementById('wh-rounds-plus'),
    whValRounds:    document.getElementById('wh-val-rounds'),
    themeToggle: document.getElementById('theme-toggle'),
    themeReset:  document.getElementById('theme-reset'),
  };

  // Load saved settings
  chrome.storage.sync.get(DEFAULTS, (s) => {
    els.intentions.checked = s.intentionsEnabled;
    els.breathwork.checked = s.breathworkEnabled;
    els.inhale.value  = Math.round(s.inhaleMs / 1000);
    els.hold.value    = Math.round(s.holdMs / 1000);
    els.exhale.value  = Math.round(s.exhaleMs / 1000);
    breathsCount = s.breathCount;
    wimHofBreaths = s.wimHofBreaths || 10;
    wimHofRounds = s.wimHofRounds || 1;
    currentPreset = s.activePreset || '';

    updateSliderLabels();
    updateDuration();
    updateConfigVisibility();
    updatePresetHighlight();

    // Restore multi-step mode if Wim Hof was saved
    const savedPreset = PRESETS[currentPreset];
    if (savedPreset && savedPreset.multiStep) {
      setMultiStepMode(true, savedPreset.description);
    }

    startPreview();
  });

  // Toggles
  els.intentions.addEventListener('change', save);
  els.breathwork.addEventListener('change', () => {
    updateConfigVisibility();
    save();
    if (els.breathwork.checked) {
      setTimeout(startPreview, 350); // wait for config to open
    }
  });

  // Sliders — continuous step (0.01) for smooth animation,
  // but we round labels during drag and snap value on release
  [els.inhale, els.hold, els.exhale].forEach(slider => {
    slider.addEventListener('input', () => {
      updateSliderLabels(); // labels show rounded integers
      updateDuration();
      checkPresetMatch();
      restartPreview();
    });
    slider.addEventListener('change', () => {
      // Snap to nearest integer on release
      slider.value = Math.round(parseFloat(slider.value));
      updateSliderLabels();
      updateDuration();
      checkPresetMatch();
      save();
    });
  });

  // Breaths stepper (− and +)
  els.breathsMinus.addEventListener('click', () => {
    if (breathsCount > 1) {
      breathsCount--;
      updateSliderLabels();
      updateDuration();
      checkPresetMatch();
      save();
    }
  });
  els.breathsPlus.addEventListener('click', () => {
    if (breathsCount < 99) {
      breathsCount++;
      updateSliderLabels();
      updateDuration();
      checkPresetMatch();
      save();
    }
  });

  // Wim Hof steppers
  els.whBreathsMinus.addEventListener('click', () => {
    if (wimHofBreaths > 5) { wimHofBreaths--; els.whValBreaths.textContent = wimHofBreaths; save(); }
  });
  els.whBreathsPlus.addEventListener('click', () => {
    if (wimHofBreaths < 50) { wimHofBreaths++; els.whValBreaths.textContent = wimHofBreaths; save(); }
  });
  els.whRoundsMinus.addEventListener('click', () => {
    if (wimHofRounds > 1) { wimHofRounds--; els.whValRounds.textContent = wimHofRounds; save(); }
  });
  els.whRoundsPlus.addEventListener('click', () => {
    if (wimHofRounds < 5) { wimHofRounds++; els.whValRounds.textContent = wimHofRounds; save(); }
  });

  // Presets
  document.querySelectorAll('.preset-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const key = chip.dataset.preset;
      const p = PRESETS[key];
      if (!p) return;

      currentPreset = key;
      updatePresetHighlight();

      if (p.multiStep) {
        // Multi-step preset (e.g. Wim Hof) — lock sliders, show description
        setMultiStepMode(true, p.description);
        save();
        restartPreview();
      } else {
        // Simple preset — unlock sliders, hide description, animate
        setMultiStepMode(false);
        applyPreset(p);
      }
    });
  });

  // Theme toggle
  chrome.storage.sync.get({ themeOverride: null }, (r) => {
    themeOverride = r.themeOverride;
    applyTheme();
  });

  els.themeToggle.addEventListener('click', () => {
    const currentlyDark = document.body.getAttribute('data-theme') === 'dark';
    themeOverride = currentlyDark ? 'light' : 'dark';
    chrome.storage.sync.set({ themeOverride });
    applyTheme();
  });

  els.themeReset.addEventListener('click', () => {
    themeOverride = null;
    chrome.storage.sync.set({ themeOverride: null });
    applyTheme();
  });
});

function updateConfigVisibility() {
  if (els.breathwork.checked) {
    els.config.classList.add('open');
    if (els.previewArea) els.previewArea.classList.add('visible');
  } else {
    els.config.classList.remove('open');
    if (els.previewArea) els.previewArea.classList.remove('visible');
  }
}

function updateSliderLabels() {
  const i = Math.round(parseFloat(els.inhale.value));
  const h = Math.round(parseFloat(els.hold.value));
  const e = Math.round(parseFloat(els.exhale.value));
  els.valInhale.textContent  = i + 's';
  els.valHold.textContent    = h === 0 ? '—' : h + 's';
  els.valExhale.textContent  = e + 's';
  els.valBreaths.textContent = breathsCount;
}

function updateDuration() {
  const i = Math.round(parseFloat(els.inhale.value));
  const h = Math.round(parseFloat(els.hold.value));
  const e = Math.round(parseFloat(els.exhale.value));
  const total = (i + h + e + h) * breathsCount;
  els.duration.textContent = `(${total} sec)`;
}

function checkPresetMatch() {
  const i = Math.round(parseFloat(els.inhale.value));
  const h = Math.round(parseFloat(els.hold.value));
  const e = Math.round(parseFloat(els.exhale.value));

  currentPreset = '';
  for (const [key, p] of Object.entries(PRESETS)) {
    if (p.inhale === i && p.hold === h && p.exhale === e && p.breaths === breathsCount) {
      currentPreset = key;
      break;
    }
  }
  updatePresetHighlight();
}

function setMultiStepMode(enabled, description) {
  const sliders = [els.inhale, els.hold, els.exhale];
  const sliderGroup = document.querySelector('.slider-group');

  // Elements that belong to the "simple" config
  const simpleEls = [sliderGroup, els.timingLabel, els.breathsSectionSimple].filter(Boolean);
  // Elements that belong to Wim Hof config
  const whEls = [els.wimhofConfig].filter(Boolean);

  if (enabled) {
    // Fade out simple config
    simpleEls.forEach(el => { el.style.transition = 'opacity 0.3s ease'; el.style.opacity = '0'; });
    setTimeout(() => {
      simpleEls.forEach(el => { el.style.display = 'none'; });
      sliders.forEach(s => { s.disabled = true; });

      // Show Wim Hof config
      els.whValBreaths.textContent = wimHofBreaths;
      els.whValRounds.textContent = wimHofRounds;
      whEls.forEach(el => { el.style.display = ''; el.style.opacity = '0'; el.style.transition = 'opacity 0.3s ease'; });
      requestAnimationFrame(() => {
        whEls.forEach(el => { el.style.opacity = '1'; });
      });
    }, 300);

    // Show description
    if (els.presetDescription) {
      els.presetDescription.textContent = description || '';
      els.presetDescription.classList.add('visible');
    }
  } else {
    // Fade out Wim Hof config
    whEls.forEach(el => { el.style.transition = 'opacity 0.3s ease'; el.style.opacity = '0'; });
    setTimeout(() => {
      whEls.forEach(el => { el.style.display = 'none'; });

      // Show simple config
      sliders.forEach(s => { s.disabled = false; });
      simpleEls.forEach(el => { el.style.display = ''; el.style.opacity = '0'; el.style.transition = 'opacity 0.3s ease'; });
      requestAnimationFrame(() => {
        simpleEls.forEach(el => { el.style.opacity = '1'; });
      });
    }, 300);

    // Hide description
    if (els.presetDescription) {
      els.presetDescription.classList.remove('visible');
    }
  }
}

function updatePresetHighlight() {
  document.querySelectorAll('.preset-chip').forEach(chip => {
    chip.classList.toggle('active', chip.dataset.preset === currentPreset);
  });
}

function save() {
  const preset = PRESETS[currentPreset];
  const settings = {
    intentionsEnabled: els.intentions.checked,
    breathworkEnabled: els.breathwork.checked,
    inhaleMs:   Math.round(parseFloat(els.inhale.value)) * 1000,
    holdMs:     Math.round(parseFloat(els.hold.value)) * 1000,
    exhaleMs:   Math.round(parseFloat(els.exhale.value)) * 1000,
    breathCount: breathsCount,
    activePreset: currentPreset,
    // If multi-step preset, store the full step data + overrides
    multiStepConfig: (preset && preset.multiStep) ? preset : null,
    wimHofBreaths: wimHofBreaths,
    wimHofRounds: wimHofRounds,
  };
  chrome.storage.sync.set(settings);
}

// ============================================================
// THEME
// ============================================================
function applyTheme() {
  let isDark;
  if (themeOverride) {
    isDark = themeOverride === 'dark';
  } else {
    isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  document.body.setAttribute('data-theme', isDark ? 'dark' : 'light');
  els.themeToggle.title = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  // Swap sun/moon SVG visibility
  const sunIcon = document.getElementById('icon-sun');
  const moonIcon = document.getElementById('icon-moon');
  if (sunIcon && moonIcon) {
    sunIcon.style.display = isDark ? 'block' : 'none';
    moonIcon.style.display = isDark ? 'none' : 'block';
  }

  // Show reset button only when overriding system default (with 3s delay)
  if (themeOverride) {
    setTimeout(() => {
      if (themeOverride) els.themeReset.classList.add('visible');
    }, 3000);
  } else {
    els.themeReset.classList.remove('visible');
  }
}

// Listen for OS theme changes (when following system)
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (!themeOverride) applyTheme();
});

// ============================================================
// LIVE PREVIEW — mini breathing visualizer
// ============================================================

let currentCycleId = 0; // increments on each restart — stale callbacks bail

function restartPreview() {
  currentCycleId++; // invalidate all pending callbacks
  clearTimeout(previewTimeout);

  // Smoothly return circle to resting (exhaled/contracted) position
  const circle = els.previewCircle;
  if (circle) {
    circle.style.transition = 'transform 0.3s ease-out';
    circle.style.transform = 'scale(0.55)';
  }

  previewTimeout = setTimeout(() => {
    startPreview();
  }, 350); // wait for the smooth return
}

function startPreview() {
  if (!els.previewCircle) return;

  const cycleId = ++currentCycleId;
  const circle = els.previewCircle;
  const phase = els.previewPhase;

  // Circle is already at scale(0.55) from restartPreview's smooth return
  phase.classList.add('fading');
  setTimeout(() => {
    phase.textContent = '';
    phase.classList.remove('fading');
  }, 200);

  function stale() {
    return cycleId !== currentCycleId;
  }

  // Check if current preset is multi-step (e.g. Wim Hof)
  const presetData = PRESETS[currentPreset];
  if (presetData && presetData.multiStep) {
    // Preview the full multi-step sequence with custom labels
    function runMultiStepPreview() {
      if (stale()) return;
      runStepPreview(0);
    }

    function runStepPreview(stepIdx) {
      if (stale()) return;
      if (stepIdx >= presetData.steps.length) {
        // Loop back to start
        runMultiStepPreview();
        return;
      }

      const step = presetData.steps[stepIdx];

      if (step.type === 'cycle') {
        // Show a few breaths of this cycle (max 3 for preview brevity)
        const previewCount = Math.min(step.count, 3);
        runCyclePreview(step, 0, previewCount, () => runStepPreview(stepIdx + 1));
      } else if (step.type === 'hold') {
        // Show hold briefly
        setPhase(step.label || 'Hold');
        circle.style.transition = 'transform 0.3s ease';
        // Contracted for empty hold, expanded for full hold
        circle.style.transform = step.label && step.label.includes('full') ? 'scale(1)' : 'scale(0.55)';
        const holdTime = step.mode === 'manual' ? 2000 : Math.min((step.duration || 3) * 1000, 3000);
        setTimeout(() => {
          if (!stale()) runStepPreview(stepIdx + 1);
        }, holdTime);
      }
    }

    function runCyclePreview(step, idx, count, onDone) {
      if (stale() || idx >= count) { onDone(); return; }

      const inhaleMs = step.inhale * 1000;
      const exhaleMs = Math.max(step.exhale * 1000, 300);

      setPhase(step.inhaleLabel || 'Inhale');
      circle.style.transition = `transform ${inhaleMs}ms ease-in-out`;
      circle.style.transform = 'scale(1)';

      setTimeout(() => {
        if (stale()) return;
        if (exhaleMs > 0) {
          setPhase(step.exhaleLabel || 'Exhale');
          circle.style.transition = `transform ${exhaleMs}ms ease-in-out`;
          circle.style.transform = 'scale(0.55)';
        }
        setTimeout(() => {
          if (!stale()) runCyclePreview(step, idx + 1, count, onDone);
        }, exhaleMs || 100);
      }, inhaleMs);
    }

    setTimeout(() => { if (!stale()) runMultiStepPreview(); }, 250);
    return;
  }

  function getValues() {
    return {
      inhale: Math.round(parseFloat(els.inhale.value)) * 1000,
      hold:   Math.round(parseFloat(els.hold.value)) * 1000,
      exhale: Math.round(parseFloat(els.exhale.value)) * 1000,
    };
  }

  function setPhase(text) {
    if (stale()) return;
    phase.classList.add('fading');
    setTimeout(() => {
      if (stale()) return;
      phase.textContent = text;
      phase.classList.remove('fading');
    }, 200);
  }

  function runCycle() {
    if (stale()) return;
    const v = getValues();
    const showHold = v.hold > 1000;

    // 1. INHALE — expand (lungs filling)
    setPhase('Inhale');
    circle.style.transition = `transform ${v.inhale}ms ease-in-out`;
    circle.style.transform = 'scale(1)';

    setTimeout(() => {
      if (stale()) return;
      // 2. HOLD after inhale
      if (showHold) setPhase('Hold');

      setTimeout(() => {
        if (stale()) return;
        // 3. EXHALE — contract (lungs emptying)
        setPhase('Exhale');
        circle.style.transition = `transform ${v.exhale}ms ease-in-out`;
        circle.style.transform = 'scale(0.55)';

        setTimeout(() => {
          if (stale()) return;
          // 4. HOLD after exhale
          if (showHold) setPhase('Hold');

          setTimeout(() => {
            if (stale()) return;
            runCycle();
          }, v.hold);
        }, v.exhale);
      }, v.hold);
    }, v.inhale);
  }

  // Small delay before first cycle
  setTimeout(() => {
    if (!stale()) runCycle();
  }, 250);
}

// ============================================================
// PRESET TRANSITION — smooth label counting + thumb pulse
// ============================================================
function applyPreset(p) {
  const sliderTargets = [
    { slider: els.inhale, label: els.valInhale, from: parseFloat(els.inhale.value), to: p.inhale, suffix: 's' },
    { slider: els.hold,   label: els.valHold,   from: parseFloat(els.hold.value),   to: p.hold,   suffix: 's', zeroText: '—' },
    { slider: els.exhale, label: els.valExhale,  from: parseFloat(els.exhale.value), to: p.exhale, suffix: 's' },
  ];

  // Breaths change immediately (no animation)
  breathsCount = p.breaths;
  els.valBreaths.textContent = breathsCount;

  // Animate sliders moving to their new positions + labels counting
  const duration = 400;
  const startTime = performance.now();

  function easeOut(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function frame(now) {
    const elapsed = now - startTime;
    const rawT = Math.min(elapsed / duration, 1);
    const t = easeOut(rawT);

    sliderTargets.forEach((target) => {
      const current = target.from + (target.to - target.from) * t;
      target.slider.value = current;

      const rounded = Math.round(current);
      if (target.zeroText && rounded === 0) {
        target.label.textContent = target.zeroText;
      } else {
        target.label.textContent = rounded + target.suffix;
      }
    });

    // Duration updates live
    const iNow = sliderTargets[0].from + (sliderTargets[0].to - sliderTargets[0].from) * t;
    const hNow = sliderTargets[1].from + (sliderTargets[1].to - sliderTargets[1].from) * t;
    const eNow = sliderTargets[2].from + (sliderTargets[2].to - sliderTargets[2].from) * t;
    const total = (Math.round(iNow) + Math.round(hNow) + Math.round(eNow) + Math.round(hNow)) * breathsCount;
    els.duration.textContent = `(${total} sec)`;

    if (rawT < 1) {
      requestAnimationFrame(frame);
    } else {
      // Snap to final integer values
      sliderTargets.forEach(t => {
        t.slider.value = t.to;
      });
      updateSliderLabels();
      updateDuration();
      save();
      restartPreview();
    }
  }

  requestAnimationFrame(frame);
}
