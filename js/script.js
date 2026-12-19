/**
 * Tirth Prajapati — Portfolio 2026
 * Handles custom pointer cursor (rAF), smooth page transitions,
 * and URL/click tool filtering on projects.html.
 */
(() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------------
     1. Smooth Page Entrance & Navigation Transitions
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
    if (prefersReducedMotion) return;

    event.preventDefault();
    document.body.classList.add('is-leaving');
    window.setTimeout(() => {
      window.location.href = url.href;
    }, 170);
  });

  /* ------------------------------------------------------------------------
     2. Custom Black Pointer Cursor with White Outline (Desktop Only)
     ------------------------------------------------------------------------ */
  const cursorEl = document.getElementById('customCursor');
  const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

  let isCursorEnabled = false;
  let rafId = null;
  let targetX = -100;
  let targetY = -100;
  let currentX = -100;
  let currentY = -100;
  let hasMoved = false;

  const ARROW_HOTSPOT_X = 4;
  const ARROW_HOTSPOT_Y = 2;
  const HAND_HOTSPOT_X = 14;
  const HAND_HOTSPOT_Y = 3;

  function canUseCustomCursor() {
    return Boolean(cursorEl) && finePointerQuery.matches && window.innerWidth >= 768;
  }

  function applyCursorTransform(x, y) {
    const isHover = cursorEl.classList.contains('is-hovering');
    const hx = isHover ? HAND_HOTSPOT_X : ARROW_HOTSPOT_X;
    const hy = isHover ? HAND_HOTSPOT_Y : ARROW_HOTSPOT_Y;
    cursorEl.style.transform = `translate3d(${(x - hx).toFixed(2)}px, ${(y - hy).toFixed(2)}px, 0)`;
  }

  function tickCursor() {
    const ease = prefersReducedMotion ? 1 : 0.36;
    currentX += (targetX - currentX) * ease;
    currentY += (targetY - currentY) * ease;
    applyCursorTransform(currentX, currentY);

    if (Math.abs(targetX - currentX) > 0.1 || Math.abs(targetY - currentY) > 0.1) {
      rafId = requestAnimationFrame(tickCursor);
    } else {
      currentX = targetX;
      currentY = targetY;
      applyCursorTransform(currentX, currentY);
      rafId = null;
    }
  }

  function scheduleCursorFrame() {
    if (!rafId) rafId = requestAnimationFrame(tickCursor);
  }

  function placeDefaultHomepageCursor() {
    if (!document.body.classList.contains('page-home') || hasMoved) return;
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

  function enableCustomCursor() {
    if (isCursorEnabled || !canUseCustomCursor()) return;
    isCursorEnabled = true;
    document.documentElement.classList.add('has-custom-cursor');
    placeDefaultHomepageCursor();
  }

  function disableCustomCursor() {
    isCursorEnabled = false;
    document.documentElement.classList.remove('has-custom-cursor');
    if (cursorEl) cursorEl.classList.remove('is-visible', 'is-hovering', 'is-pressed');
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function syncCursorMode() {
    if (canUseCustomCursor()) enableCustomCursor();
    else disableCustomCursor();
  }

  if (cursorEl) {
    syncCursorMode();

    window.addEventListener('resize', () => {
      syncCursorMode();
      if (isCursorEnabled && !hasMoved) placeDefaultHomepageCursor();
    });

    if (typeof finePointerQuery.addEventListener === 'function') {
      finePointerQuery.addEventListener('change', syncCursorMode);
    }

    window.addEventListener('touchstart', disableCustomCursor, { passive: true });

    document.addEventListener('mousemove', (event) => {
      if (!isCursorEnabled) return;
      if (!hasMoved) {
        hasMoved = true;
        currentX = event.clientX;
        currentY = event.clientY;
      }
      targetX = event.clientX;
      targetY = event.clientY;
      cursorEl.classList.add('is-visible');
      scheduleCursorFrame();

      const interactive = event.target.closest('a, button, [data-cursor="interactive"]');
      cursorEl.classList.toggle('is-hovering', Boolean(interactive));
    });

    document.addEventListener('mouseleave', () => {
      if (!isCursorEnabled) return;
      cursorEl.classList.remove('is-visible', 'is-hovering', 'is-pressed');
    });

    document.addEventListener('mousedown', () => {
      if (isCursorEnabled) cursorEl.classList.add('is-pressed');
    });

    document.addEventListener('mouseup', () => {
      if (isCursorEnabled) cursorEl.classList.remove('is-pressed');
    });
  }

  /* ------------------------------------------------------------------------
     3. Category Filtering on photos.html & videos.html
     ------------------------------------------------------------------------ */
  const filterPills = document.querySelectorAll('.tool-pill[data-filter]');
  const mediaCards = document.querySelectorAll('.media-card[data-category]');
  const videoSections = document.querySelectorAll('.video-section');

  if (filterPills.length && mediaCards.length) {
    filterPills.forEach((pill) => {
      pill.setAttribute('aria-pressed', pill.classList.contains('is-active') ? 'true' : 'false');
      pill.addEventListener('click', () => {
        const selected = pill.getAttribute('data-filter');
        filterPills.forEach((item) => {
          const active = item === pill;
          item.classList.toggle('is-active', active);
          item.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        mediaCards.forEach((card) => {
          const cats = (card.getAttribute('data-category') || '').split(/\s+/);
          card.classList.toggle('is-hidden', selected !== 'all' && !cats.includes(selected));
        });
        videoSections.forEach((sec) => {
          const visibleCards = sec.querySelectorAll('.media-card:not(.is-hidden)').length;
          sec.classList.toggle('is-hidden', visibleCards === 0);
        });
      });
    });
  }

  /* ------------------------------------------------------------------------
     4. Video Player Real Duration & Single-Play Control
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
     5. Photo Lightbox Modal (photos.html)
     ------------------------------------------------------------------------ */
  const lightbox = document.getElementById('photoLightbox');
  const lightboxImg = document.getElementById('lightboxImg');
  const lightboxTitle = document.getElementById('lightboxTitle');
  const lightboxDesc = document.getElementById('lightboxDesc');

  if (lightbox && lightboxImg && lightboxTitle && lightboxDesc) {
    const closeModal = () => {
      lightbox.hidden = true;
      document.body.style.overflow = '';
    };

    document.querySelectorAll('.photo-zoom-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        lightboxImg.src = btn.getAttribute('data-full-src') || '';
        lightboxImg.alt = btn.getAttribute('data-full-title') || '';
        lightboxTitle.textContent = btn.getAttribute('data-full-title') || '';
        lightboxDesc.textContent = btn.getAttribute('data-full-desc') || '';
        lightbox.hidden = false;
        document.body.style.overflow = 'hidden';
      });
    });

    lightbox.querySelectorAll('[data-close-lightbox]').forEach((el) => {
      el.addEventListener('click', closeModal);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !lightbox.hidden) closeModal();
    });
  }
})();
