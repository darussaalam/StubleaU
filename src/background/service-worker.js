importScripts('/src/shared/settings.js');

(function () {
  'use strict';

  const { STORAGE_KEY, DEFAULT_SETTINGS, loadSettings, saveSettings } = globalThis.StubleAuSettings;

  function isAnyEnabled(settings) {
    return Boolean(
      settings &&
      settings.autoScrollEnabled &&
      (settings.youtubeEnabled || settings.facebookEnabled || settings.instagramEnabled)
    );
  }

  function applyBadge(enabled) {
    if (!chrome.action) {
      return;
    }
    if (enabled) {
      chrome.action.setBadgeText({ text: 'ON' });
      chrome.action.setBadgeBackgroundColor({ color: '#CC0000' });
      chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
      return;
    }
    chrome.action.setBadgeText({ text: 'OFF' });
    chrome.action.setBadgeBackgroundColor({ color: '#0F0F0F' });
    chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
  }

  function syncBadgeFromStorage() {
    loadSettings()
      .then((settings) => applyBadge(isAnyEnabled(settings)))
      .catch(() => applyBadge(isAnyEnabled(DEFAULT_SETTINGS)));
  }

  chrome.runtime.onInstalled.addListener(() => {
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      if (!result || !result[STORAGE_KEY]) {
        saveSettings(DEFAULT_SETTINGS)
          .then((saved) => applyBadge(isAnyEnabled(saved)))
          .catch(() => {});
      } else {
        saveSettings(result[STORAGE_KEY])
          .then((saved) => applyBadge(isAnyEnabled(saved)))
          .catch(() => {});
      }
    });
  });

  chrome.runtime.onStartup.addListener(syncBadgeFromStorage);

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[STORAGE_KEY]) {
      return;
    }
    applyBadge(isAnyEnabled(changes[STORAGE_KEY].newValue));
  });

  syncBadgeFromStorage();
})();
