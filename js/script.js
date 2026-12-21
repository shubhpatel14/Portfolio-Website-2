/**
 * Tirth Prajapati — Portfolio 2026
 * Interactive Retro Desktop Experience:
 * - Unified rAF loop for 4-state custom cursor, background parallax, & dock wave magnification
 * - Draggable, minimizable, closable, boundary-clamped desktop windows
 * - Live clock/date, welcome sticky note, initial toast, & optional Web Audio lo-fi toggle
 * - Scoped photo/video filtering, single-play video control, & photo lightbox
 */
(() => {
  'use strict';

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isReducedMotion = () => reducedMotionQuery.matches;
  const anyFinePointerQuery = window.matchMedia('(any-hover: hover), (any-pointer: fine), (pointer: fine)');

  /* ------------------------------------------------------------------------
     1. Smooth Page Entrance & Non-Window Link Transitions
     ------------------------------------------------------------------------ */
  function revealPage() {
    document.body.classList.remove('is-entering', 'is-leaving');
  }

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) revealPage();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(revealPage));
  } else {
    requestAnimationFrame(revealPage);
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (!link) return;
    if (link.hasAttribute('data-window-trigger') && document.getElementById('desktopWindows')) return;

    const href = link.getAttribute('href');
    if (
      !href ||
      href.startsWith('#') ||
      href.startsWith('mailto:') ||
      link.target === '_blank' ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) return;
    if (isReducedMotion()) return;

    event.preventDefault();
    document.body.classList.add('is-leaving');
    window.setTimeout(() => {
      window.location.href = url.href;
    }, 170);
  });

  /* ------------------------------------------------------------------------
     2. Unified 60fps Engine: Custom 4-State Cursor + Dock Wave Magnification
     ------------------------------------------------------------------------ */
  const cursorEl = document.getElementById('customCursor');
  const macosDock = document.getElementById('macosDock');
  const dockItems = macosDock ? [...macosDock.querySelectorAll('.dock-item')] : [];

  let isDesktopPointer = false;
  let lastInputWasTouch = false;
  let rafId = null;
  let hasMoved = false;

  // Cursor state
  let targetX = -100;
  let targetY = -100;
  let currentX = -100;
  let currentY = -100;

  // Cached dock geometry in CSS pixels (refreshed automatically on zoom/resize/font load)
  let dockMouseX = null;
  let isHoveringDock = false;
  let dockBounds = null;
  let dockItemHeight = 60;
  let dockBaseCenters = dockItems.map(() => 0);
  let dockBaseWidths = dockItems.map(() => 64);
  let dockBaseWidth = 640;
  let dockStep = 76;
  let dockIsSingleRow = true;
  const dockScales = dockItems.map(() => 1);
  const dockLifts = dockItems.map(() => 0);
  const dockTxs = dockItems.map(() => 0);
  const dockAtRest = dockItems.map(() => true);
  let dockBgScaleX = 1;

  function measureDockCenters() {
    if (!dockItems.length || !macosDock) return;
    const dockRect = macosDock.getBoundingClientRect();
    dockBounds = dockRect;
    dockBaseWidth = dockRect.width || 640;

    const rects = dockItems.map((item) => item.getBoundingClientRect());
    dockBaseCenters = rects.map((r) => r.left + r.width * 0.5);
    dockBaseWidths = rects.map((r) => r.width || 64);
    dockItemHeight = rects[0]?.height || 60;

    if (rects.length > 1) {
      dockIsSingleRow = Math.abs(rects[rects.length - 1].top - rects[0].top) < 8;
      if (dockIsSingleRow) {
        dockStep = Math.max(40, (dockBaseCenters[dockBaseCenters.length - 1] - dockBaseCenters[0]) / (dockBaseCenters.length - 1));
      }
    }
  }

  function canMagnifyDock() {
    return dockItems.length > 0 && dockIsSingleRow && !lastInputWasTouch && window.innerWidth >= 600;
  }

  const HOTSPOTS = {
    arrow: [4, 2],
    hand: [14, 3],
    grab: [18, 18],
    grabbing: [18, 18],
  };

  function getCursorMode() {
    if (!cursorEl) return 'arrow';
    if (cursorEl.classList.contains('is-grabbing')) return 'grabbing';
    if (cursorEl.classList.contains('is-grab')) return 'grab';
    if (cursorEl.classList.contains('is-hovering')) return 'hand';
    return 'arrow';
  }

  function applyCursorTransform(x, y) {
    if (!cursorEl) return;
    const [hx, hy] = HOTSPOTS[getCursorMode()];
    cursorEl.style.transform = `translate3d(${Math.round(x - hx)}px, ${Math.round(y - hy)}px, 0)`;
  }

  function placeDefaultHomepageCursor() {
    if (!cursorEl || !document.body.classList.contains('page-home') || hasMoved) return;
    const brHandle = document.querySelector('.bbox-handle--br');
    if (!brHandle) return;
    const rect = brHandle.getBoundingClientRect();
    targetX = rect.left + rect.width * 0.5;
    targetY = rect.top + rect.height * 0.5;
    currentX = targetX;
    currentY = targetY;
    applyCursorTransform(currentX, currentY);
    cursorEl.classList.add('is-visible');
  }

  function resetDockStyles() {
    dockMouseX = null;
    isHoveringDock = false;
    dockBgScaleX = 1;
    if (macosDock) macosDock.style.removeProperty('--dock-bg-sx');
    dockItems.forEach((item, idx) => {
      dockScales[idx] = 1;
      dockLifts[idx] = 0;
      dockTxs[idx] = 0;
      dockAtRest[idx] = true;
      item.classList.remove('is-dock-hovered');
      item.style.removeProperty('--dock-scale');
      item.style.removeProperty('--dock-lift');
      item.style.removeProperty('--dock-tx');
      item.style.removeProperty('--dock-z');
    });
  }

  function tickFrame() {
    let needsMore = false;
    const reduced = isReducedMotion();
    const ease = reduced ? 1 : 0.42;

    // 1. Custom Cursor
    if (cursorEl && isDesktopPointer && hasMoved) {
      currentX += (targetX - currentX) * ease;
      currentY += (targetY - currentY) * ease;
      if (Math.abs(targetX - currentX) > 0.25 || Math.abs(targetY - currentY) > 0.25) {
        needsMore = true;
      } else {
        currentX = targetX;
        currentY = targetY;
      }
      applyCursorTransform(currentX, currentY);
    }

    // 2. Authentic macOS Dock Distance Magnification + Zero-Overlap Spread
    if (canMagnifyDock()) {
      if (!dockBounds || !dockBaseWidth) measureDockCenters();
      const sigma = Math.max(64, dockStep * 1.06);
      const maxBoost = reduced ? 0.55 : 0.92; // Hovered ~1.92x, neighbors ~1.5x-1.59x
      const maxLift = reduced ? 0 : 10;
      const lerpRate = reduced ? 1 : (dockMouseX !== null ? 0.52 : 0.36);

      let closestIdx = -1;
      let minDist = Infinity;

      // Pass 1: Distance-based Gaussian scale + lift lerp
      dockItems.forEach((item, idx) => {
        let desiredScale = 1;
        let desiredLift = 0;

        if (dockMouseX !== null) {
          const dx = dockMouseX - dockBaseCenters[idx];
          const absDx = Math.abs(dx);
          if (absDx < minDist) {
            minDist = absDx;
            closestIdx = idx;
          }
          const influence = Math.exp(-(dx * dx) / (2 * sigma * sigma));
          desiredScale = 1 + maxBoost * influence;
          desiredLift = -maxLift * influence;
        }

        dockScales[idx] += (desiredScale - dockScales[idx]) * lerpRate;
        dockLifts[idx] += (desiredLift - dockLifts[idx]) * lerpRate;

        if (Math.abs(desiredScale - dockScales[idx]) > 0.002 || Math.abs(desiredLift - dockLifts[idx]) > 0.04) {
          needsMore = true;
        } else {
          dockScales[idx] = desiredScale;
          dockLifts[idx] = desiredLift;
        }
      });

      // Pass 2: Accumulate horizontal icon expansion & spread neighbors cleanly away from cursor
      let leftAccum = 0;
      const rawCenterShift = dockItems.map((_, idx) => {
        const extra = (dockScales[idx] - 1) * dockBaseWidths[idx];
        const center = leftAccum + extra * 0.5;
        leftAccum += extra;
        return center;
      });
      const totalExtra = leftAccum;

      let cursorAnchorShift = totalExtra * 0.5;
      if (dockMouseX !== null && dockBaseCenters.length > 1) {
        if (dockMouseX <= dockBaseCenters[0]) {
          cursorAnchorShift = rawCenterShift[0];
        } else if (dockMouseX >= dockBaseCenters[dockBaseCenters.length - 1]) {
          cursorAnchorShift = rawCenterShift[dockBaseCenters.length - 1];
        } else {
          for (let i = 0; i < dockBaseCenters.length - 1; i++) {
            const c0 = dockBaseCenters[i];
            const c1 = dockBaseCenters[i + 1];
            if (dockMouseX >= c0 && dockMouseX <= c1) {
              const t = (dockMouseX - c0) / (c1 - c0 || 1);
              cursorAnchorShift = rawCenterShift[i] + (rawCenterShift[i + 1] - rawCenterShift[i]) * t;
              break;
            }
          }
        }
      }

      const spreadFactor = 0.86;
      dockItems.forEach((item, idx) => {
        const desiredTx = dockMouseX !== null || totalExtra > 0.5
          ? (rawCenterShift[idx] - cursorAnchorShift) * spreadFactor
          : 0;
        dockTxs[idx] += (desiredTx - dockTxs[idx]) * lerpRate;

        const isHoveredItem = dockMouseX !== null && idx === closestIdx;
        item.classList.toggle('is-dock-hovered', isHoveredItem);

        const isSettledRest =
          dockMouseX === null &&
          Math.abs(1 - dockScales[idx]) <= 0.002 &&
          Math.abs(dockLifts[idx]) <= 0.04 &&
          Math.abs(dockTxs[idx]) <= 0.1;

        if (isSettledRest) {
          dockScales[idx] = 1;
          dockLifts[idx] = 0;
          dockTxs[idx] = 0;
          if (!dockAtRest[idx]) {
            dockAtRest[idx] = true;
            item.style.removeProperty('--dock-scale');
            item.style.removeProperty('--dock-lift');
            item.style.removeProperty('--dock-tx');
            item.style.removeProperty('--dock-z');
          }
          return;
        }

        dockAtRest[idx] = false;
        if (Math.abs(desiredTx - dockTxs[idx]) > 0.1) needsMore = true;

        item.style.setProperty('--dock-scale', dockScales[idx].toFixed(3));
        item.style.setProperty('--dock-lift', `${dockLifts[idx].toFixed(1)}px`);
        item.style.setProperty('--dock-tx', `${dockTxs[idx].toFixed(1)}px`);
        item.style.setProperty('--dock-z', String(Math.round(dockScales[idx] * 10)));
      });

      const desiredBgSx = totalExtra > 0.5 ? 1 + (totalExtra * 0.72) / (dockBaseWidth || 640) : 1;
      dockBgScaleX += (desiredBgSx - dockBgScaleX) * lerpRate;
      if (Math.abs(desiredBgSx - dockBgScaleX) > 0.001) {
        needsMore = true;
      } else {
        dockBgScaleX = desiredBgSx;
      }
      if (macosDock) {
        if (dockMouseX === null && Math.abs(dockBgScaleX - 1) <= 0.001) {
          dockBgScaleX = 1;
          macosDock.style.removeProperty('--dock-bg-sx');
        } else {
          macosDock.style.setProperty('--dock-bg-sx', dockBgScaleX.toFixed(4));
        }
      }
    }

    rafId = needsMore ? requestAnimationFrame(tickFrame) : null;
  }

  function scheduleFrame() {
    if (!rafId) rafId = requestAnimationFrame(tickFrame);
  }

  function canUseDesktopFeatures() {
    return !lastInputWasTouch && window.innerWidth >= 600 && (anyFinePointerQuery.matches || hasMoved);
  }

  function syncDesktopMode() {
    measureDockCenters();
    isDesktopPointer = canUseDesktopFeatures();
    if (isDesktopPointer && cursorEl) {
      document.documentElement.classList.add('has-custom-cursor');
      placeDefaultHomepageCursor();
    } else {
      document.documentElement.classList.remove('has-custom-cursor');
      if (cursorEl) cursorEl.classList.remove('is-visible', 'is-hovering', 'is-grab', 'is-grabbing', 'is-pressed');
    }
    if (!canMagnifyDock()) {
      resetDockStyles();
    }
  }

  syncDesktopMode();
  requestAnimationFrame(measureDockCenters);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(measureDockCenters);
  }
  window.addEventListener('resize', () => {
    syncDesktopMode();
    if (isDesktopPointer && !hasMoved) placeDefaultHomepageCursor();
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', measureDockCenters);
  }
  if (typeof ResizeObserver !== 'undefined' && macosDock) {
    const dockObserver = new ResizeObserver(measureDockCenters);
    dockObserver.observe(macosDock);
  }
  if (typeof anyFinePointerQuery.addEventListener === 'function') {
    anyFinePointerQuery.addEventListener('change', syncDesktopMode);
  }

  function updateCursorHoverState(target) {
    if (!cursorEl || !isDesktopPointer || !target) return;
    if (cursorEl.classList.contains('is-grabbing')) return;

    const interactive = target.closest('a, button, .portfolio-letter, [data-cursor="interactive"]');
    const dragBar = !interactive && target.closest('[data-drag-handle]');

    cursorEl.classList.toggle('is-hovering', Boolean(interactive));
    cursorEl.classList.toggle('is-grab', Boolean(dragBar));
  }

  function isPointerInsideDockZone(clientX, clientY, target) {
    if (!macosDock || !dockBounds) return false;
    if (target && target.closest && target.closest('#macosDock')) return true;
    if (!isHoveringDock) return false;
    // Keep tracking while cursor moves across the upper enlarged portion of magnified icons
    const headroom = Math.max(58, dockItemHeight * 1.15);
    const padX = Math.max(24, dockBaseWidth * 0.08);
    return (
      clientX >= dockBounds.left - padX &&
      clientX <= dockBounds.right + padX &&
      clientY >= dockBounds.top - headroom &&
      clientY <= dockBounds.bottom + 14
    );
  }

  function handlePointerMove(clientX, clientY, target, pointerType) {
    if (pointerType === 'touch') {
      lastInputWasTouch = true;
      syncDesktopMode();
      return;
    }

    if (lastInputWasTouch) {
      lastInputWasTouch = false;
      syncDesktopMode();
    }

    if (!isDesktopPointer && window.innerWidth >= 600) {
      hasMoved = true;
      syncDesktopMode();
    }

    if (!hasMoved) {
      hasMoved = true;
      currentX = clientX;
      currentY = clientY;
    }

    targetX = clientX;
    targetY = clientY;

    if (isDesktopPointer && cursorEl) {
      cursorEl.classList.add('is-visible');
      updateCursorHoverState(target);
    }

    if (canMagnifyDock()) {
      const insideDock = isPointerInsideDockZone(clientX, clientY, target);
      if (insideDock) {
        if (!isHoveringDock) measureDockCenters();
        isHoveringDock = true;
        dockMouseX = clientX;
      } else if (isHoveringDock || dockMouseX !== null) {
        isHoveringDock = false;
        dockMouseX = null;
      }
    }

    scheduleFrame();
  }

  function handlePointerLeaveViewport() {
    if (cursorEl) cursorEl.classList.remove('is-visible', 'is-hovering', 'is-grab', 'is-grabbing', 'is-pressed');
    isHoveringDock = false;
    dockMouseX = null;
    scheduleFrame();
  }

  if (window.PointerEvent) {
    document.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch') {
        lastInputWasTouch = true;
        syncDesktopMode();
        return;
      }
      if (lastInputWasTouch) {
        lastInputWasTouch = false;
        syncDesktopMode();
      }
      if (cursorEl && isDesktopPointer) cursorEl.classList.add('is-pressed');
    }, { passive: true });

    document.addEventListener('pointermove', (event) => {
      handlePointerMove(event.clientX, event.clientY, event.target, event.pointerType || 'mouse');
    }, { passive: true });

    document.addEventListener('pointerup', () => {
      if (cursorEl && isDesktopPointer) cursorEl.classList.remove('is-pressed');
    }, { passive: true });

    document.addEventListener('pointerleave', handlePointerLeaveViewport);

    if (macosDock) {
      macosDock.addEventListener('pointerenter', (event) => {
        if (event.pointerType === 'touch') return;
        measureDockCenters();
        if (canMagnifyDock()) {
          isHoveringDock = true;
          dockMouseX = event.clientX;
          scheduleFrame();
        }
      });
      macosDock.addEventListener('pointerleave', (event) => {
        if (event.pointerType === 'touch') return;
        if (!isPointerInsideDockZone(event.clientX, event.clientY, null)) {
          isHoveringDock = false;
          dockMouseX = null;
          scheduleFrame();
        }
      });
    }
  } else {
    document.addEventListener('mousemove', (event) => {
      handlePointerMove(event.clientX, event.clientY, event.target, 'mouse');
    }, { passive: true });
    document.addEventListener('mousedown', () => {
      if (cursorEl && isDesktopPointer) cursorEl.classList.add('is-pressed');
    });
    document.addEventListener('mouseup', () => {
      if (cursorEl && isDesktopPointer) cursorEl.classList.remove('is-pressed');
    });
    document.addEventListener('mouseleave', handlePointerLeaveViewport);
  }

  window.addEventListener('blur', handlePointerLeaveViewport);

  /* ------------------------------------------------------------------------
     3. Draggable, Minimizable, Boundary-Clamped Desktop Windows
     ------------------------------------------------------------------------ */
  const windowsContainer = document.getElementById('desktopWindows');
  const windowMap = new Map();
  const windowTimers = new Map();
  const genieRafs = new Map();
  const bounceTimers = new WeakMap();
  let topZ = 50;
  let openCascade = 0;

  function clearWindowTimer(name) {
    const id = windowTimers.get(name);
    if (id) {
      window.clearTimeout(id);
      windowTimers.delete(name);
    }
    const raf = genieRafs.get(name);
    if (raf) {
      cancelAnimationFrame(raf);
      genieRafs.delete(name);
    }
  }

  function resetGenieState(winEl, name) {
    winEl.classList.remove('is-genie');
    winEl.style.clipPath = '';
    winEl.style.webkitClipPath = '';
    winEl.style.opacity = '';
    const clipPathEl = document.querySelector(`#genieClip-${name} path`);
    if (clipPathEl) {
      clipPathEl.setAttribute('d', 'M0 0 C0 0.48, 0 0.52, 0 1 L1 1 C1 0.52, 1 0.48, 1 0 Z');
    }
  }

  function getTriggerCenter(trigger) {
    if (trigger) {
      const r = trigger.getBoundingClientRect();
      return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
    }
    return { x: window.innerWidth * 0.5, y: window.innerHeight - 48 };
  }

  function runGenieAnimation(winEl, name, trigger, fromX, fromY, reverse, onDone) {
    const clipPathEl = document.querySelector(`#genieClip-${name} path`);
    const w = winEl.offsetWidth || 680;
    const h = winEl.offsetHeight || 480;
    const iconCenter = getTriggerCenter(trigger);

    const winCenterX = fromX + w * 0.5;
    const dxNorm = Math.max(-0.75, Math.min(0.75, (iconCenter.x - winCenterX) / w));
    const targetNormX = Math.max(0.08, Math.min(0.92, 0.5 + dxNorm * 0.42));

    const sxEnd = 0.16;
    const syEnd = 0.14;
    const txEnd = iconCenter.x - targetNormX * w * sxEnd;
    const tyEnd = iconCenter.y - h * syEnd;

    const duration = reverse ? 400 : 420;
    const startTime = performance.now();

    winEl.classList.add('is-genie');
    if (clipPathEl) {
      const clipCss = `url(#genieClip-${name})`;
      winEl.style.clipPath = clipCss;
      winEl.style.webkitClipPath = clipCss;
    }

    const lerp = (a, b, t) => a + (b - a) * t;

    const step = (now) => {
      const rawT = Math.min(1, (now - startTime) / duration);
      // Smooth cubic ease
      const eased = rawT < 0.5
        ? 4 * rawT * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 3) * 0.5;
      const p = reverse ? 1 - eased : eased;

      // Genie funnel: bottom edge pinches & bends into icon first; top lags behind cleanly
      const botProgress = Math.pow(p, 0.68);
      const topProgress = Math.pow(p, 1.55);

      const botCenter = lerp(0.5, targetNormX, botProgress);
      const botHalf = lerp(0.5, 0.045, botProgress);
      const bl = Math.max(0, Math.min(1, botCenter - botHalf));
      const br = Math.max(0, Math.min(1, botCenter + botHalf));

      const topCenter = lerp(0.5, targetNormX, topProgress * 0.85);
      const topHalf = lerp(0.5, 0.065, topProgress);
      const tl = Math.max(0, Math.min(1, topCenter - topHalf));
      const tr = Math.max(0, Math.min(1, topCenter + topHalf));

      if (clipPathEl) {
        const d = `M${tl.toFixed(4)} 0 C${tl.toFixed(4)} 0.48, ${bl.toFixed(4)} 0.52, ${bl.toFixed(4)} 1 L${br.toFixed(4)} 1 C${br.toFixed(4)} 0.52, ${tr.toFixed(4)} 0.48, ${tr.toFixed(4)} 0 Z`;
        clipPathEl.setAttribute('d', d);
      }

      const moveT = Math.pow(p, 1.12);
      const sx = lerp(1, sxEnd, moveT);
      const sy = lerp(1, syEnd, Math.pow(p, 1.32));
      const curTx = lerp(fromX, txEnd, moveT);
      const curTy = lerp(fromY, tyEnd, moveT);
      const alpha = p > 0.82 ? Math.max(0, 1 - (p - 0.82) / 0.18) : 1;

      winEl.style.transform = `translate3d(${curTx.toFixed(1)}px, ${curTy.toFixed(1)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      winEl.style.opacity = alpha.toFixed(3);

      if (rawT < 1) {
        genieRafs.set(name, requestAnimationFrame(step));
      } else {
        genieRafs.delete(name);
        resetGenieState(winEl, name);
        onDone();
      }
    };

    genieRafs.set(name, requestAnimationFrame(step));
  }

  function bounceDockItem(item) {
    if (!item || isReducedMotion()) return;
    const prev = bounceTimers.get(item);
    if (prev) window.clearTimeout(prev);
    item.classList.remove('is-launching');
    void item.offsetWidth;
    item.classList.add('is-launching');
    const id = window.setTimeout(() => {
      item.classList.remove('is-launching');
      bounceTimers.delete(item);
    }, 480);
    bounceTimers.set(item, id);
  }

  function pauseWindowVideos(winEl) {
    winEl.querySelectorAll('video').forEach((v) => {
      if (!v.paused) v.pause();
    });
  }

  function getDockTrigger(name) {
    return document.querySelector(`[data-window-trigger="${name}"]`);
  }

  function getDockOriginTransform(winEl, trigger, targetW, targetH, s0 = 0.08) {
    const w = targetW || winEl.offsetWidth || 680;
    const h = targetH || winEl.offsetHeight || 480;
    if (trigger) {
      const r = trigger.getBoundingClientRect();
      const iconCx = r.left + r.width * 0.5;
      const iconCy = r.top + r.height * 0.5;
      const tx = Math.round(iconCx - (w * s0) * 0.5);
      const ty = Math.round(iconCy - (h * s0) * 0.5);
      return `translate3d(${tx}px, ${ty}px, 0) scale(${s0})`;
    }
    const cx = Math.round((window.innerWidth - w * s0) * 0.5);
    const cy = Math.round(window.innerHeight - 60);
    return `translate3d(${cx}px, ${cy}px, 0) scale(${s0})`;
  }

  function setWindowPos(winEl, x, y, scale = 1) {
    const clamped = clampWindowPos(winEl, x, y);
    const rx = Math.round(clamped.x);
    const ry = Math.round(clamped.y);
    winEl.dataset.x = String(rx);
    winEl.dataset.y = String(ry);
    winEl.style.transform = `translate3d(${rx}px, ${ry}px, 0) scale(${scale})`;
    return clamped;
  }

  function clampWindowPos(winEl, x, y) {
    const margin = 8;
    const topSafe = window.innerWidth < 640 ? 52 : 56;
    const dockReserve = window.innerWidth < 768 ? 118 : 96;
    const w = winEl.offsetWidth || 680;
    const h = winEl.offsetHeight || 480;

    const maxX = Math.max(margin, window.innerWidth - w - margin);
    const maxY = Math.max(topSafe, window.innerHeight - h - dockReserve);

    return {
      x: Math.min(Math.max(margin, x), maxX),
      y: Math.min(Math.max(topSafe, y), maxY),
    };
  }

  function focusWindow(winEl) {
    topZ += 1;
    winEl.style.zIndex = String(topZ);
  }

  function openDesktopWindow(name) {
    const winEl = windowMap.get(name);
    if (!winEl) return;

    clearWindowTimer(name);
    resetGenieState(winEl, name);

    const trigger = getDockTrigger(name);
    const wasHidden = winEl.hidden;
    const wasMinimized = winEl.classList.contains('is-minimized');
    const wasClosing = winEl.classList.contains('is-closing');
    const needsLaunch = wasHidden || wasMinimized || wasClosing;

    winEl.hidden = false;
    winEl.classList.remove('is-closing', 'is-minimized');
    focusWindow(winEl);

    if (trigger) {
      trigger.classList.add('is-open');
      trigger.classList.remove('is-minimized');
      if (needsLaunch) bounceDockItem(trigger);
    }

    let destX;
    let destY;
    if (!winEl.dataset.positioned) {
      const offset = (openCascade % 3) * 24;
      openCascade += 1;
      destX = (window.innerWidth - winEl.offsetWidth) * 0.5 + offset;
      destY = Math.max(58, (window.innerHeight - winEl.offsetHeight) * 0.42 + offset);
      winEl.dataset.positioned = 'true';
    } else {
      destX = parseFloat(winEl.dataset.x || '0');
      destY = parseFloat(winEl.dataset.y || '60');
    }

    const clamped = clampWindowPos(winEl, destX, destY);
    destX = Math.round(clamped.x);
    destY = Math.round(clamped.y);

    if (!needsLaunch || isReducedMotion()) {
      winEl.classList.remove('is-staging');
      setWindowPos(winEl, destX, destY, 1);
      return;
    }

    // Restoring a minimized window reverses the macOS Genie effect out of the dock icon
    if (wasMinimized) {
      winEl.classList.remove('is-staging');
      runGenieAnimation(winEl, name, trigger, destX, destY, true, () => {
        setWindowPos(winEl, destX, destY, 1);
      });
      return;
    }

    // Fresh folder/app launch scales smoothly from the dock icon with bounce + staggered reveal
    const originTransform = getDockOriginTransform(winEl, trigger, winEl.offsetWidth, winEl.offsetHeight, 0.08);
    winEl.classList.add('is-staging');
    winEl.style.transform = originTransform;
    void winEl.offsetWidth;

    const timerId = window.setTimeout(() => {
      winEl.classList.remove('is-staging');
      setWindowPos(winEl, destX, destY, 1);
      windowTimers.delete(name);
    }, 65);
    windowTimers.set(name, timerId);
  }

  function closeDesktopWindow(name) {
    const winEl = windowMap.get(name);
    if (!winEl || winEl.hidden) return;
    clearWindowTimer(name);
    resetGenieState(winEl, name);
    pauseWindowVideos(winEl);

    const trigger = getDockTrigger(name);
    if (trigger) trigger.classList.remove('is-open', 'is-minimized');

    if (isReducedMotion()) {
      winEl.hidden = true;
      winEl.classList.remove('is-closing', 'is-staging');
      return;
    }

    winEl.classList.remove('is-staging', 'is-minimized');
    winEl.classList.add('is-closing');
    winEl.style.transform = getDockOriginTransform(winEl, trigger, winEl.offsetWidth, winEl.offsetHeight, 0.14);

    const timerId = window.setTimeout(() => {
      if (winEl.classList.contains('is-closing')) {
        winEl.hidden = true;
        winEl.classList.remove('is-closing');
      }
      windowTimers.delete(name);
    }, 260);
    windowTimers.set(name, timerId);
  }

  function minimizeDesktopWindow(name) {
    const winEl = windowMap.get(name);
    if (!winEl || winEl.hidden) return;
    clearWindowTimer(name);
    resetGenieState(winEl, name);
    pauseWindowVideos(winEl);

    const trigger = getDockTrigger(name);
    if (trigger) {
      trigger.classList.remove('is-open');
      trigger.classList.add('is-minimized');
    }

    if (isReducedMotion()) {
      winEl.classList.add('is-minimized');
      winEl.hidden = true;
      return;
    }

    const fromX = parseFloat(winEl.dataset.x || '0');
    const fromY = parseFloat(winEl.dataset.y || '60');
    winEl.classList.remove('is-staging', 'is-closing');
    winEl.classList.add('is-minimized');

    runGenieAnimation(winEl, name, trigger, fromX, fromY, false, () => {
      if (winEl.classList.contains('is-minimized')) {
        winEl.hidden = true;
      }
    });
  }

  if (windowsContainer) {
    windowsContainer.querySelectorAll('.os-window[data-window]').forEach((winEl) => {
      const name = winEl.getAttribute('data-window');
      windowMap.set(name, winEl);

      winEl.addEventListener('pointerdown', () => focusWindow(winEl));

      winEl.querySelectorAll('.traffic-btn[data-action]').forEach((btn) => {
        btn.addEventListener('click', (event) => {
          event.stopPropagation();
          const action = btn.getAttribute('data-action');
          if (action === 'close') closeDesktopWindow(name);
          else if (action === 'minimize') minimizeDesktopWindow(name);
          else if (action === 'maximize') {
            winEl.classList.toggle('is-maximized');
            const cx = (window.innerWidth - winEl.offsetWidth) * 0.5;
            const cy = Math.max(56, (window.innerHeight - winEl.offsetHeight) * 0.42);
            setWindowPos(winEl, cx, cy, 1);
          }
        });
      });

      const titlebar = winEl.querySelector('[data-drag-handle]');
      if (titlebar) {
        let dragging = false;
        let startPointerX = 0;
        let startPointerY = 0;
        let startWinX = 0;
        let startWinY = 0;

        titlebar.addEventListener('pointerdown', (event) => {
          if (event.target.closest('button, a')) return;
          dragging = true;
          focusWindow(winEl);
          winEl.classList.add('is-dragging');
          if (cursorEl && isDesktopPointer) {
            cursorEl.classList.remove('is-grab', 'is-hovering');
            cursorEl.classList.add('is-grabbing');
          }
          startPointerX = event.clientX;
          startPointerY = event.clientY;
          startWinX = parseFloat(winEl.dataset.x || '0');
          startWinY = parseFloat(winEl.dataset.y || '60');
          titlebar.setPointerCapture(event.pointerId);
        });

        titlebar.addEventListener('pointermove', (event) => {
          if (!dragging) return;
          const nx = startWinX + (event.clientX - startPointerX);
          const ny = startWinY + (event.clientY - startPointerY);
          setWindowPos(winEl, nx, ny, 1);
        });

        const endDrag = () => {
          if (!dragging) return;
          dragging = false;
          winEl.classList.remove('is-dragging');
          if (cursorEl) cursorEl.classList.remove('is-grabbing');
        };

        titlebar.addEventListener('pointerup', endDrag);
        titlebar.addEventListener('pointercancel', endDrag);
      }
    });

    document.querySelectorAll('[data-window-trigger]').forEach((trigger) => {
      trigger.addEventListener('click', (event) => {
        event.preventDefault();
        const name = trigger.getAttribute('data-window-trigger');
        const winEl = windowMap.get(name);
        if (!winEl) return;
        const isOpenVisible =
          !winEl.hidden &&
          !winEl.classList.contains('is-minimized') &&
          !winEl.classList.contains('is-closing');

        if (!isOpenVisible) {
          openDesktopWindow(name);
        } else {
          focusWindow(winEl);
        }
      });
    });

    // Subtle dock bounce feedback on non-window dock icons
    dockItems.forEach((item) => {
      if (item.hasAttribute('data-window-trigger')) return;
      item.addEventListener('click', () => bounceDockItem(item));
    });

    window.addEventListener('resize', () => {
      windowMap.forEach((winEl) => {
        if (!winEl.hidden && !winEl.classList.contains('is-minimized')) {
          const curX = parseFloat(winEl.dataset.x || '0');
          const curY = parseFloat(winEl.dataset.y || '60');
          setWindowPos(winEl, curX, curY, 1);
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
     4. Subtle Desktop Widgets: Clock/Date, Sticky Note, Toast & Lo-Fi Audio
     ------------------------------------------------------------------------ */
  const clockDateEl = document.getElementById('clockDate');
  const clockTimeEl = document.getElementById('clockTime');

  function updateClock() {
    if (!clockDateEl || !clockTimeEl) return;
    const now = new Date();
    clockDateEl.textContent = now.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    clockTimeEl.textContent = now.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  if (clockDateEl && clockTimeEl) {
    updateClock();
    window.setInterval(updateClock, 15000);
  }

  const stickyEl = document.getElementById('welcomeSticky');
  const closeStickyBtn = document.getElementById('closeSticky');
  if (stickyEl && closeStickyBtn) {
    closeStickyBtn.addEventListener('click', () => stickyEl.classList.add('is-dismissed'));
  }

  const toastEl = document.getElementById('desktopToast');
  const closeToastBtn = document.getElementById('closeToast');
  if (toastEl) {
    const showTimer = window.setTimeout(() => {
      toastEl.classList.add('is-visible');
    }, isReducedMotion() ? 100 : 750);

    const hideTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 6800);

    if (closeToastBtn) {
      closeToastBtn.addEventListener('click', () => {
        window.clearTimeout(showTimer);
        window.clearTimeout(hideTimer);
        toastEl.classList.remove('is-visible');
      });
    }
  }

  // Optional Mini Lo-Fi Music Toggle (Strictly OFF by default)
  const musicBtn = document.getElementById('musicToggle');
  let audioCtx = null;
  let musicTimer = null;
  let isMusicPlaying = false;

  function playAmbientChord(ctx, freqs) {
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 680;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.032, now + 0.6);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

    filter.connect(master);
    master.connect(ctx.destination);

    freqs.forEach((hz) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 3.5);
    });
  }

  function stopAmbientMusic() {
    isMusicPlaying = false;
    if (musicTimer) {
      window.clearInterval(musicTimer);
      musicTimer = null;
    }
    if (audioCtx && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  }

  function startAmbientMusic() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    audioCtx.resume().catch(() => {});
    isMusicPlaying = true;

    // Warm Fmaj7 -> Em7 -> Dm9 -> Cmaj7 progression
    const chords = [
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 329.63],
      [130.81, 164.81, 196.0, 246.94],
    ];
    let step = 0;
    playAmbientChord(audioCtx, chords[step]);
    musicTimer = window.setInterval(() => {
      if (!isMusicPlaying) return;
      step = (step + 1) % chords.length;
      playAmbientChord(audioCtx, chords[step]);
    }, 3200);
  }

  if (musicBtn) {
    musicBtn.addEventListener('click', () => {
      const next = !isMusicPlaying;
      musicBtn.classList.toggle('is-playing', next);
      musicBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
      const label = musicBtn.querySelector('.music-label');
      if (label) label.textContent = next ? 'Music: ON' : 'Music: OFF';
      if (next) startAmbientMusic();
      else stopAmbientMusic();
    });
  }

  /* ------------------------------------------------------------------------
     5. Scoped Category Filtering (Photos & Videos Windows + Subpages)
     ------------------------------------------------------------------------ */
  document.querySelectorAll('.tool-pill[data-filter]').forEach((pill) => {
    pill.setAttribute('aria-pressed', pill.classList.contains('is-active') ? 'true' : 'false');
    pill.addEventListener('click', () => {
      const selected = pill.getAttribute('data-filter');
      const scopeId = pill.getAttribute('data-scope');
      const scopeEl = scopeId ? document.getElementById(scopeId) : document;
      if (!scopeEl) return;

      scopeEl.querySelectorAll('.tool-pill[data-filter]').forEach((item) => {
        const active = item === pill;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      scopeEl.querySelectorAll('.media-card[data-category]').forEach((card) => {
        const cats = (card.getAttribute('data-category') || '').split(/\s+/);
        card.classList.toggle('is-hidden', selected !== 'all' && !cats.includes(selected));
      });

      scopeEl.querySelectorAll('.video-section').forEach((sec) => {
        const visibleCards = sec.querySelectorAll('.media-card:not(.is-hidden)').length;
        sec.classList.toggle('is-hidden', visibleCards === 0);
      });
    });
  });

  /* ------------------------------------------------------------------------
     6. Video Player Real Duration & Single-Play Control
     ------------------------------------------------------------------------ */
  const galleryVideos = document.querySelectorAll('.media-card__frame video');
  galleryVideos.forEach((video) => {
    video.addEventListener('loadedmetadata', () => {
      const durBadge = video.closest('.media-card')?.querySelector('.video-duration');
      if (durBadge && Number.isFinite(video.duration)) {
        const mins = Math.floor(video.duration / 60);
        const secs = Math.floor(video.duration % 60).toString().padStart(2, '0');
        durBadge.textContent = `${mins}:${secs}`;
      }
    });

    video.addEventListener('play', () => {
      galleryVideos.forEach((other) => {
        if (other !== video && !other.paused) other.pause();
      });
    });
  });

  /* ------------------------------------------------------------------------
     7. Photo Lightbox Modal & Escape Key Handling
     ------------------------------------------------------------------------ */
  const lightbox = document.getElementById('photoLightbox');
  const lightboxImg = document.getElementById('lightboxImg');
  const lightboxTitle = document.getElementById('lightboxTitle');
  const lightboxDesc = document.getElementById('lightboxDesc');

  const closeModal = () => {
    if (!lightbox) return;
    lightbox.hidden = true;
    if (!document.getElementById('desktopWindows')) {
      document.body.style.overflow = '';
    }
  };

  if (lightbox && lightboxImg && lightboxTitle && lightboxDesc) {
    document.querySelectorAll('.photo-zoom-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        lightboxImg.src = btn.getAttribute('data-full-src') || '';
        lightboxImg.alt = btn.getAttribute('data-full-title') || '';
        lightboxTitle.textContent = btn.getAttribute('data-full-title') || '';
        lightboxDesc.textContent = btn.getAttribute('data-full-desc') || '';
        lightbox.hidden = false;
        if (!document.getElementById('desktopWindows')) {
          document.body.style.overflow = 'hidden';
        }
      });
    });

    lightbox.querySelectorAll('[data-close-lightbox]').forEach((el) => {
      el.addEventListener('click', closeModal);
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (lightbox && !lightbox.hidden) {
      closeModal();
      return;
    }
    // Close topmost open desktop window on Escape
    let topWin = null;
    let highestZ = -1;
    windowMap.forEach((winEl, name) => {
      if (!winEl.hidden && !winEl.classList.contains('is-minimized')) {
        const z = parseInt(winEl.style.zIndex || '0', 10);
        if (z > highestZ) {
          highestZ = z;
          topWin = name;
        }
      }
    });
    if (topWin) closeDesktopWindow(topWin);
  });
})();
