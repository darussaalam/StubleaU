(function (root) {
  'use strict';

  function isElementVisible(el) {
    if (!el || !el.isConnected) {
      return false;
    }
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return false;
      }
    }
    return true;
  }

  function getViewportOverlap(el, win) {
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return 0;
    }
    const viewHeight = (win && win.innerHeight) || 800;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(rect.bottom, viewHeight) - Math.max(rect.top, 0));
  }

  function findBestViewportVideo(doc, win, minWidth, minHeight) {
    const videos = Array.from(doc.querySelectorAll('video'));
    if (videos.length === 0) {
      return null;
    }

    let best = null;
    let bestScore = -1;

    for (const video of videos) {
      if (!video.isConnected) {
        continue;
      }
      const rect = typeof video.getBoundingClientRect === 'function'
        ? video.getBoundingClientRect()
        : { top: 0, bottom: 800, width: 360, height: 640 };

      if (rect.width < minWidth || rect.height < minHeight) {
        continue;
      }

      const overlap = getViewportOverlap(video, win);
      if (overlap <= 0) {
        continue;
      }

      const playingBoost = !video.paused ? 120 : 0;
      const score = overlap + playingBoost;
      if (score > bestScore) {
        bestScore = score;
        best = video;
      }
    }

    return best;
  }

  function findSingleVideoScope(video, findTargetInNode, maxDepth) {
    if (!video) {
      return null;
    }
    let cur = video.parentElement;
    let depth = 0;
    let fallbackScope = null;

    while (cur && depth < maxDepth) {
      const videoCount = cur.querySelectorAll ? cur.querySelectorAll('video').length : 1;
      if (videoCount > 1) {
        break;
      }
      fallbackScope = cur;
      if (findTargetInNode(cur)) {
        return cur;
      }
      if (cur.tagName && cur.tagName.toLowerCase() === 'body') {
        break;
      }
      cur = cur.parentElement;
      depth += 1;
    }

    return fallbackScope || video.parentElement;
  }

  function findScrollableAncestor(el, win) {
    let cur = el ? el.parentElement : null;
    while (cur) {
      const tag = cur.tagName ? cur.tagName.toLowerCase() : '';
      if (tag === 'html' || tag === 'body') {
        break;
      }
      const hasOverflowSpace = typeof cur.scrollHeight === 'number' &&
        typeof cur.clientHeight === 'number' &&
        cur.scrollHeight > cur.clientHeight + 50;

      if (hasOverflowSpace) {
        if (win && typeof win.getComputedStyle === 'function') {
          const overflowY = win.getComputedStyle(cur).overflowY;
          if (overflowY === 'auto' || overflowY === 'scroll') {
            return cur;
          }
        } else {
          return cur;
        }
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function dispatchArrowDown(doc) {
    if (typeof KeyboardEvent !== 'function') {
      return false;
    }
    const target = doc.activeElement || doc.body || doc;
    if (!target || typeof target.dispatchEvent !== 'function') {
      return false;
    }
    const eventInit = {
      key: 'ArrowDown',
      code: 'ArrowDown',
      keyCode: 40,
      which: 40,
      bubbles: true,
      cancelable: true
    };
    target.dispatchEvent(new KeyboardEvent('keydown', eventInit));
    target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
    return true;
  }

  function isYouTubeButtonLiked(button) {
    if (!button) {
      return false;
    }
    if (button.getAttribute('aria-pressed') === 'true') {
      return true;
    }
    const pressedAncestor = button.closest('[aria-pressed="true"]');
    if (pressedAncestor && pressedAncestor.closest('#like-button, ytd-like-button-renderer, like-button-view-model')) {
      return true;
    }
    const label = button.getAttribute('aria-label') || '';
    return /\bunlike\b|batal suka/i.test(label);
  }

  const youtubeAdapter = {
    id: 'youtube',

    findActiveContainer(doc, win) {
      const active = doc.querySelector('ytd-reel-video-renderer[is-active]');
      if (active) {
        return active;
      }
      const candidates = Array.from(doc.querySelectorAll('ytd-reel-video-renderer'));
      if (candidates.length === 0) {
        return null;
      }
      let best = null;
      let bestOverlap = 0;
      for (const el of candidates) {
        const overlap = getViewportOverlap(el, win);
        if (overlap > bestOverlap) {
          bestOverlap = overlap;
          best = el;
        }
      }
      return best || candidates[0];
    },

    findActiveVideo(container, doc) {
      if (container) {
        const scoped = container.querySelector('video.html5-main-video, video');
        if (scoped) {
          return scoped;
        }
      }
      return doc.querySelector('ytd-shorts video.html5-main-video, ytd-shorts video');
    },

    isAdActive(container) {
      if (!container) {
        return false;
      }
      if (container.querySelector('.html5-video-player.ad-showing')) {
        return true;
      }
      const adSlot = container.querySelector('ytd-ad-slot-renderer');
      return Boolean(adSlot && isElementVisible(adSlot));
    },

    findLikeButton(container, doc) {
      const scope = container || doc;
      const prioritySelectors = [
        '#like-button button',
        'ytd-like-button-renderer button',
        'like-button-view-model button'
      ];

      for (const selector of prioritySelectors) {
        const buttons = Array.from(scope.querySelectorAll(selector));
        for (const btn of buttons) {
          if (!btn.closest('#dislike-button, dislike-button-view-model') && isElementVisible(btn)) {
            return btn;
          }
        }
      }

      const actionButtons = Array.from(scope.querySelectorAll('#actions button[aria-label]'));
      for (const btn of actionButtons) {
        const label = btn.getAttribute('aria-label') || '';
        if (
          !btn.closest('#dislike-button, dislike-button-view-model') &&
          /\blike\b|\bsuka\b/i.test(label) &&
          !/dislike|tidak suka/i.test(label) &&
          isElementVisible(btn)
        ) {
          return btn;
        }
      }

      return null;
    },

    isButtonLiked: isYouTubeButtonLiked,

    advanceToNext(container, doc, win) {
      const nextButton = doc.querySelector('#navigation-button-down button');
      if (
        nextButton &&
        !nextButton.disabled &&
        nextButton.getAttribute('aria-disabled') !== 'true' &&
        isElementVisible(nextButton)
      ) {
        nextButton.click();
        return 'button';
      }

      if (container) {
        let sibling = container.nextElementSibling;
        while (sibling) {
          if (sibling.tagName && sibling.tagName.toLowerCase() === 'ytd-reel-video-renderer') {
            if (typeof sibling.scrollIntoView === 'function') {
              sibling.scrollIntoView({ behavior: 'smooth', block: 'start' });
              return 'sibling';
            }
          }
          sibling = sibling.nextElementSibling;
        }
      }

      const shortsContainer = doc.querySelector('#shorts-container') || doc.querySelector('ytd-shorts');
      if (shortsContainer && typeof shortsContainer.scrollBy === 'function') {
        const step = shortsContainer.clientHeight || (win && win.innerHeight) || 700;
        shortsContainer.scrollBy({ top: step, behavior: 'smooth' });
        return 'container';
      }

      return 'none';
    }
  };

  function findFacebookLikeInScope(scope) {
    if (!scope || !scope.querySelectorAll) {
      return null;
    }
    const candidates = Array.from(scope.querySelectorAll('[role="button"][aria-label], button[aria-label]'));
    for (const btn of candidates) {
      const label = (btn.getAttribute('aria-label') || '').trim();
      if (/^(like|unlike|remove like|suka|sukai|hapus suka|batal suka|batalkan suka|liked|disukai)$/i.test(label)) {
        if (isElementVisible(btn)) {
          return btn;
        }
      }
    }
    return null;
  }

  const facebookAdapter = {
    id: 'facebook',

    findActiveContainer(doc, win) {
      const video = findBestViewportVideo(doc, win, 100, 140);
      if (!video) {
        return doc.querySelector('[role="dialog"], [role="main"]');
      }
      return findSingleVideoScope(video, findFacebookLikeInScope, 12);
    },

    findActiveVideo(container, doc, win) {
      if (container) {
        const scoped = container.querySelector('video');
        if (scoped && isElementVisible(scoped)) {
          return scoped;
        }
      }
      return findBestViewportVideo(doc, win, 100, 140);
    },

    isAdActive(container) {
      if (!container) {
        return false;
      }
      const adMarker = container.querySelector('a[href*="/ads/about"], [data-ad-preview]');
      return Boolean(adMarker && isElementVisible(adMarker));
    },

    findLikeButton(container, doc) {
      const scoped = findFacebookLikeInScope(container);
      if (scoped) {
        return scoped;
      }
      const dialogOrMain = doc.querySelector('[role="dialog"]') || doc.querySelector('[role="main"]');
      return findFacebookLikeInScope(dialogOrMain);
    },

    isButtonLiked(button) {
      if (!button) {
        return false;
      }
      if (button.getAttribute('aria-pressed') === 'true') {
        return true;
      }
      const label = (button.getAttribute('aria-label') || '').trim();
      return /^(unlike|remove like|hapus suka|batal suka|batalkan suka|liked|disukai)$/i.test(label);
    },

    advanceToNext(container, doc, win) {
      const scope = doc.querySelector('[role="dialog"]') || doc;
      const nextButtons = Array.from(scope.querySelectorAll('[role="button"][aria-label], button[aria-label]'));
      for (const btn of nextButtons) {
        const label = (btn.getAttribute('aria-label') || '').trim();
        if (
          /^(next card|next reel|next video|next|kartu berikutnya|reel berikutnya|video berikutnya|berikutnya)$/i.test(label) &&
          !btn.disabled &&
          btn.getAttribute('aria-disabled') !== 'true' &&
          isElementVisible(btn)
        ) {
          btn.click();
          return 'button';
        }
      }

      const activeVideo = this.findActiveVideo(container, doc, win);
      const scroller = findScrollableAncestor(activeVideo || container, win);
      if (scroller && typeof scroller.scrollBy === 'function') {
        scroller.scrollBy({ top: scroller.clientHeight || (win && win.innerHeight) || 700, behavior: 'smooth' });
        return 'scroller';
      }

      if (dispatchArrowDown(doc)) {
        return 'keyboard';
      }

      if (win && typeof win.scrollBy === 'function') {
        win.scrollBy({ top: win.innerHeight || 700, behavior: 'smooth' });
        return 'window';
      }

      return 'none';
    }
  };

  function findInstagramLikeInScope(scope) {
    if (!scope || !scope.querySelectorAll) {
      return null;
    }
    const svgs = Array.from(scope.querySelectorAll('svg[aria-label]'));
    for (const svg of svgs) {
      if (svg.closest('ul')) {
        continue;
      }
      const label = (svg.getAttribute('aria-label') || '').trim();
      if (!/^(like|unlike|suka|batal suka|batal menyukai)$/i.test(label)) {
        continue;
      }
      if (typeof svg.getBoundingClientRect === 'function') {
        const rect = svg.getBoundingClientRect();
        // Reel action icons are >= 18px; inline comment hearts are ~12px.
        if (rect.width > 0 && rect.width < 18) {
          continue;
        }
      }
      const clickable = svg.closest('button, [role="button"]');
      if (clickable && isElementVisible(clickable)) {
        return clickable;
      }
    }

    const directButtons = Array.from(scope.querySelectorAll('button[aria-label], [role="button"][aria-label]'));
    for (const btn of directButtons) {
      if (btn.closest('ul')) {
        continue;
      }
      const label = (btn.getAttribute('aria-label') || '').trim();
      if (/^(like|unlike|suka|batal suka|batal menyukai)$/i.test(label) && isElementVisible(btn)) {
        return btn;
      }
    }
    return null;
  }

  const instagramAdapter = {
    id: 'instagram',

    findActiveContainer(doc, win) {
      const video = findBestViewportVideo(doc, win, 100, 140);
      if (!video) {
        return doc.querySelector('article, main');
      }
      const article = video.closest('article');
      if (article && findInstagramLikeInScope(article)) {
        return article;
      }
      return findSingleVideoScope(video, findInstagramLikeInScope, 12);
    },

    findActiveVideo(container, doc, win) {
      if (container) {
        const scoped = container.querySelector('video');
        if (scoped && isElementVisible(scoped)) {
          return scoped;
        }
      }
      return findBestViewportVideo(doc, win, 100, 140);
    },

    isAdActive() {
      return false;
    },

    findLikeButton(container, doc) {
      const scoped = findInstagramLikeInScope(container);
      if (scoped) {
        return scoped;
      }
      const main = doc.querySelector('main');
      return findInstagramLikeInScope(main);
    },

    isButtonLiked(button) {
      if (!button) {
        return false;
      }
      if (button.getAttribute('aria-pressed') === 'true') {
        return true;
      }
      const ownLabel = (button.getAttribute('aria-label') || '').trim();
      if (/^(unlike|batal suka|batal menyukai)$/i.test(ownLabel)) {
        return true;
      }
      const svg = button.querySelector('svg[aria-label]');
      if (svg) {
        const svgLabel = (svg.getAttribute('aria-label') || '').trim();
        return /^(unlike|batal suka|batal menyukai)$/i.test(svgLabel);
      }
      return false;
    },

    advanceToNext(container, doc, win) {
      const activeVideo = this.findActiveVideo(container, doc, win);
      const scroller = findScrollableAncestor(activeVideo || container, win);
      if (scroller && typeof scroller.scrollBy === 'function') {
        scroller.scrollBy({ top: scroller.clientHeight || (win && win.innerHeight) || 700, behavior: 'smooth' });
        return 'scroller';
      }

      if (activeVideo && typeof activeVideo.getBoundingClientRect === 'function') {
        const curTop = activeVideo.getBoundingClientRect().top;
        const videos = Array.from(doc.querySelectorAll('video'));
        for (const v of videos) {
          if (v === activeVideo) {
            continue;
          }
          if (typeof v.getBoundingClientRect === 'function' && v.getBoundingClientRect().top > curTop + 100) {
            if (typeof v.scrollIntoView === 'function') {
              v.scrollIntoView({ behavior: 'smooth', block: 'center' });
              return 'next-video';
            }
          }
        }
      }

      const nextSvg = Array.from(doc.querySelectorAll('svg[aria-label]')).find((svg) => {
        const lbl = (svg.getAttribute('aria-label') || '').trim();
        return /^(next|down chevron|berikutnya)$/i.test(lbl);
      });
      const nextBtn = nextSvg ? nextSvg.closest('button, [role="button"]') : null;
      if (nextBtn && isElementVisible(nextBtn)) {
        nextBtn.click();
        return 'button';
      }

      if (win && typeof win.scrollBy === 'function') {
        win.scrollBy({ top: win.innerHeight || 700, behavior: 'smooth' });
        return 'window';
      }

      if (dispatchArrowDown(doc)) {
        return 'keyboard';
      }

      return 'none';
    }
  };

  const ADAPTERS = {
    youtube: youtubeAdapter,
    facebook: facebookAdapter,
    instagram: instagramAdapter
  };

  function getAdapter(platformId) {
    return ADAPTERS[platformId] || null;
  }

  root.StubleAuAdapters = {
    ADAPTERS,
    getAdapter,
    isElementVisible
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.StubleAuAdapters;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
