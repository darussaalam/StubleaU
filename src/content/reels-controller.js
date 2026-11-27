(function (root) {
  'use strict';

  const Settings = root.StubleAuSettings;
  const Adapters = root.StubleAuAdapters;

  function detectVideoEnd(state, currentTime, duration, endedEvent) {
    if (endedEvent) {
      return true;
    }
    if (!Number.isFinite(duration) || duration < 1) {
      return false;
    }

    const leadThreshold = duration <= 2 ? 0.25 : 0.55;
    if (currentTime < duration - leadThreshold) {
      state.hasPlayedFromEarlier = true;
    }

    if (!state.hasPlayedFromEarlier) {
      return false;
    }

    const nearEnd = currentTime >= duration - 0.22;
    // Vertical reel players loop natively, so timeupdate can jump back near 0 before ended fires.
    const wrappedAround = state.prevTime >= duration - 0.7 && currentTime < state.prevTime - 0.5 && currentTime < 1.0;

    return nearEnd || wrappedAround;
  }

  function pressLikeIfNeeded(adapter, container, doc, settings) {
    if (!settings.autoLikeEnabled) {
      return { action: 'skipped_disabled' };
    }

    const button = adapter.findLikeButton(container, doc);
    if (!button) {
      return { action: 'button_not_found' };
    }

    if (adapter.isButtonLiked(button)) {
      return { action: 'already_liked' };
    }

    button.click();
    return { action: 'liked' };
  }

  function createController(options) {
    const doc = (options && options.doc) || document;
    const win = (options && options.win) || window;
    let settings = Object.assign({}, Settings.DEFAULT_SETTINGS);
    let currentPlatform = null;
    let currentAdapter = null;
    let currentVideo = null;
    let currentContainer = null;
    let isTransitioning = false;
    let transitionTimer = null;
    let unlockTimer = null;
    let progressState = {
      url: '',
      prevTime: 0,
      hasPlayedFromEarlier: false
    };

    function resetVideoProgress(url) {
      progressState = {
        url: url || (win.location ? win.location.href : ''),
        prevTime: 0,
        hasPlayedFromEarlier: false
      };
    }

    function clearPendingTimers() {
      if (transitionTimer) {
        clearTimeout(transitionTimer);
        transitionTimer = null;
      }
      if (unlockTimer) {
        clearTimeout(unlockTimer);
        unlockTimer = null;
      }
    }

    function isActiveForCurrentPage() {
      const platform = Settings.detectPlatformFromUrl(win.location.href);
      if (!platform) {
        return false;
      }
      return settings.autoScrollEnabled && Settings.isPlatformEnabled(settings, platform);
    }

    function triggerScrollSequence(adapter, video, container) {
      if (isTransitioning || !isActiveForCurrentPage()) {
        return;
      }
      isTransitioning = true;

      const likeResult = pressLikeIfNeeded(adapter, container, doc, settings);
      const waitMs = likeResult.action === 'liked' ? settings.scrollDelayMs : 60;

      // Pause briefly after liking so a looped reel does not restart audio mid-transition.
      if (likeResult.action === 'liked' && video && !video.paused && typeof video.pause === 'function') {
        video.pause();
      }

      transitionTimer = setTimeout(() => {
        transitionTimer = null;
        if (isActiveForCurrentPage() && adapter) {
          adapter.advanceToNext(container, doc, win);
        }
        unlockTimer = setTimeout(() => {
          unlockTimer = null;
          isTransitioning = false;
          resetVideoProgress(win.location.href);
        }, 900);
      }, waitMs);
    }

    function onTimeUpdate() {
      if (isTransitioning || !currentVideo || !currentAdapter || !isActiveForCurrentPage()) {
        return;
      }
      if (currentVideo.paused || currentVideo.seeking || currentAdapter.isAdActive(currentContainer)) {
        return;
      }

      const activeUrl = win.location.href;
      if (progressState.url !== activeUrl) {
        resetVideoProgress(activeUrl);
      }

      const ct = currentVideo.currentTime;
      const dur = currentVideo.duration;
      if (detectVideoEnd(progressState, ct, dur, false)) {
        triggerScrollSequence(currentAdapter, currentVideo, currentContainer);
        return;
      }
      progressState.prevTime = ct;
    }

    function onEnded() {
      if (isTransitioning || !currentVideo || !currentAdapter || !isActiveForCurrentPage()) {
        return;
      }
      if (currentAdapter.isAdActive(currentContainer)) {
        return;
      }
      triggerScrollSequence(currentAdapter, currentVideo, currentContainer);
    }

    function detachVideo() {
      if (!currentVideo) {
        return;
      }
      currentVideo.removeEventListener('timeupdate', onTimeUpdate);
      currentVideo.removeEventListener('ended', onEnded);
      currentVideo = null;
    }

    function syncActiveTarget() {
      const platform = Settings.detectPlatformFromUrl(win.location.href);
      const adapter = platform ? Adapters.getAdapter(platform) : null;

      if (!platform || !adapter) {
        detachVideo();
        currentPlatform = null;
        currentAdapter = null;
        currentContainer = null;
        return;
      }

      if (platform !== currentPlatform) {
        detachVideo();
        clearPendingTimers();
        isTransitioning = false;
        currentPlatform = platform;
        currentAdapter = adapter;
        currentContainer = null;
      }

      const container = adapter.findActiveContainer(doc, win);
      const video = adapter.findActiveVideo(container, doc, win);

      if (container !== currentContainer) {
        currentContainer = container;
        isTransitioning = false;
        clearPendingTimers();
        resetVideoProgress(win.location.href);
      }

      if (video !== currentVideo) {
        detachVideo();
        if (video) {
          currentVideo = video;
          resetVideoProgress(win.location.href);
          currentVideo.addEventListener('timeupdate', onTimeUpdate);
          currentVideo.addEventListener('ended', onEnded);
        }
      }
    }

    function getStatus() {
      syncActiveTarget();
      const platform = Settings.detectPlatformFromUrl(win.location.href);
      const adapter = platform ? Adapters.getAdapter(platform) : null;
      const likeBtn = adapter ? adapter.findLikeButton(currentContainer, doc) : null;

      let likeState = 'unavailable';
      if (likeBtn && adapter) {
        likeState = adapter.isButtonLiked(likeBtn) ? 'liked' : 'unliked';
      }

      return {
        platform,
        isSupportedPage: Boolean(platform),
        platformEnabled: platform ? Settings.isPlatformEnabled(settings, platform) : false,
        hasVideo: Boolean(currentVideo),
        videoPaused: currentVideo ? Boolean(currentVideo.paused) : null,
        likeState,
        isTransitioning,
        url: win.location.href
      };
    }

    function updateSettings(nextSettings) {
      settings = Settings.normalizeSettings(nextSettings);
      if (!isActiveForCurrentPage()) {
        clearPendingTimers();
        isTransitioning = false;
      }
    }

    return {
      syncActiveTarget,
      getStatus,
      updateSettings,
      destroy() {
        clearPendingTimers();
        detachVideo();
      }
    };
  }

  function startInBrowser() {
    const controller = createController({ doc: document, win: window });

    Settings.loadSettings()
      .then((loaded) => controller.updateSettings(loaded))
      .catch(() => {});

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local' && changes[Settings.STORAGE_KEY]) {
          controller.updateSettings(changes[Settings.STORAGE_KEY].newValue);
        }
      });
    }

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (message && message.type === 'STUBLEAU_GET_STATUS') {
          sendResponse(controller.getStatus());
        }
      });
    }

    let pendingSync = false;
    function scheduleSync() {
      if (pendingSync) {
        return;
      }
      pendingSync = true;
      setTimeout(() => {
        pendingSync = false;
        controller.syncActiveTarget();
      }, 120);
    }

    const observer = new MutationObserver(scheduleSync);
    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['is-active', 'aria-pressed']
      });
    }

    window.addEventListener('yt-navigate-finish', () => controller.syncActiveTarget());
    window.addEventListener('popstate', () => controller.syncActiveTarget());

    // Periodic guard catches SPA pushState swaps across YouTube, Facebook, and Instagram.
    setInterval(() => controller.syncActiveTarget(), 600);
    controller.syncActiveTarget();
  }

  const exported = {
    detectVideoEnd,
    pressLikeIfNeeded,
    createController
  };

  root.StubleAuController = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    startInBrowser();
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
