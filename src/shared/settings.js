(function (root) {
  'use strict';

  const STORAGE_KEY = 'stubleAuSettings';

  const DEFAULT_SETTINGS = Object.freeze({
    autoScrollEnabled: true,
    autoLikeEnabled: true,
    youtubeEnabled: true,
    facebookEnabled: true,
    instagramEnabled: true,
    scrollDelayMs: 350
  });

  const PLATFORM_INFO = Object.freeze({
    youtube: {
      id: 'youtube',
      label: 'YouTube Shorts',
      settingKey: 'youtubeEnabled',
      defaultUrl: 'https://www.youtube.com/shorts'
    },
    facebook: {
      id: 'facebook',
      label: 'Facebook Reels',
      settingKey: 'facebookEnabled',
      defaultUrl: 'https://www.facebook.com/reel/'
    },
    instagram: {
      id: 'instagram',
      label: 'Instagram Reels',
      settingKey: 'instagramEnabled',
      defaultUrl: 'https://www.instagram.com/reels/'
    }
  });

  function normalizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const delay = Number(src.scrollDelayMs);
    return {
      autoScrollEnabled: typeof src.autoScrollEnabled === 'boolean'
        ? src.autoScrollEnabled
        : DEFAULT_SETTINGS.autoScrollEnabled,
      autoLikeEnabled: typeof src.autoLikeEnabled === 'boolean'
        ? src.autoLikeEnabled
        : DEFAULT_SETTINGS.autoLikeEnabled,
      youtubeEnabled: typeof src.youtubeEnabled === 'boolean'
        ? src.youtubeEnabled
        : DEFAULT_SETTINGS.youtubeEnabled,
      facebookEnabled: typeof src.facebookEnabled === 'boolean'
        ? src.facebookEnabled
        : DEFAULT_SETTINGS.facebookEnabled,
      instagramEnabled: typeof src.instagramEnabled === 'boolean'
        ? src.instagramEnabled
        : DEFAULT_SETTINGS.instagramEnabled,
      scrollDelayMs: Number.isFinite(delay) && delay >= 0 && delay <= 3000
        ? delay
        : DEFAULT_SETTINGS.scrollDelayMs
    };
  }

  function loadSettings() {
    return new Promise((resolve, reject) => {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
        reject(new Error('Penyimpanan ekstensi tidak tersedia.'));
        return;
      }

      chrome.storage.local.get([STORAGE_KEY], (result) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(normalizeSettings(result ? result[STORAGE_KEY] : null));
      });
    });
  }

  function saveSettings(partial) {
    return loadSettings().then((current) => {
      const next = normalizeSettings(Object.assign({}, current, partial));
      return new Promise((resolve, reject) => {
        chrome.storage.local.set({ [STORAGE_KEY]: next }, () => {
          if (chrome.runtime && chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve(next);
        });
      });
    });
  }

  function detectPlatformFromUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') {
      return null;
    }
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      const path = parsed.pathname.toLowerCase();

      if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com') {
        return path.startsWith('/shorts') ? 'youtube' : null;
      }
      if (host === 'www.facebook.com' || host === 'web.facebook.com' || host === 'm.facebook.com' || host === 'facebook.com') {
        return (path.startsWith('/reel') || path.includes('/reel/') || path.startsWith('/reels')) ? 'facebook' : null;
      }
      if (host === 'www.instagram.com' || host === 'instagram.com') {
        return path.startsWith('/reel') ? 'instagram' : null;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function detectHostSite(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') {
      return null;
    }
    try {
      const host = new URL(rawUrl).hostname.toLowerCase();
      if (host.endsWith('youtube.com')) return 'youtube';
      if (host.endsWith('facebook.com')) return 'facebook';
      if (host.endsWith('instagram.com')) return 'instagram';
      return null;
    } catch (_) {
      return null;
    }
  }

  function isSupportedReelUrl(rawUrl) {
    return detectPlatformFromUrl(rawUrl) !== null;
  }

  function isPlatformEnabled(settings, platform) {
    const info = PLATFORM_INFO[platform];
    if (!info || !settings) {
      return false;
    }
    return Boolean(settings[info.settingKey]);
  }

  const api = {
    STORAGE_KEY,
    DEFAULT_SETTINGS,
    PLATFORM_INFO,
    normalizeSettings,
    loadSettings,
    saveSettings,
    detectPlatformFromUrl,
    detectHostSite,
    isSupportedReelUrl,
    isPlatformEnabled
  };

  root.StubleAuSettings = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
