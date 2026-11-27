(function () {
  'use strict';

  const Settings = globalThis.StubleAuSettings;

  const elements = {
    masterBadge: document.getElementById('master-badge'),
    toggleScroll: document.getElementById('toggle-autoscroll'),
    toggleLike: document.getElementById('toggle-autolike'),
    toggleYoutube: document.getElementById('toggle-youtube'),
    toggleFacebook: document.getElementById('toggle-facebook'),
    toggleInstagram: document.getElementById('toggle-instagram'),
    scrollHint: document.getElementById('autoscroll-hint'),
    likeHint: document.getElementById('autolike-hint'),
    platformsSummary: document.getElementById('platforms-summary'),
    statusPanel: document.getElementById('status-panel'),
    statusMessage: document.getElementById('status-message'),
    statusActions: document.getElementById('status-actions'),
    statusActionBtn: document.getElementById('status-action-btn')
  };

  let currentSettings = Object.assign({}, Settings.DEFAULT_SETTINGS);
  let currentActionHandler = null;
  let isSaving = false;

  const SWITCH_BINDINGS = [
    { el: elements.toggleScroll, key: 'autoScrollEnabled' },
    { el: elements.toggleLike, key: 'autoLikeEnabled' },
    { el: elements.toggleYoutube, key: 'youtubeEnabled' },
    { el: elements.toggleFacebook, key: 'facebookEnabled' },
    { el: elements.toggleInstagram, key: 'instagramEnabled' }
  ];

  function countEnabledPlatforms() {
    let count = 0;
    if (currentSettings.youtubeEnabled) count += 1;
    if (currentSettings.facebookEnabled) count += 1;
    if (currentSettings.instagramEnabled) count += 1;
    return count;
  }

  function renderSettings() {
    const scrollOn = Boolean(currentSettings.autoScrollEnabled);
    const likeOn = Boolean(currentSettings.autoLikeEnabled);
    const activePlatforms = countEnabledPlatforms();
    const overallActive = scrollOn && activePlatforms > 0;

    for (const binding of SWITCH_BINDINGS) {
      binding.el.setAttribute('aria-checked', String(Boolean(currentSettings[binding.key])));
      binding.el.disabled = isSaving;
    }

    elements.masterBadge.textContent = overallActive ? 'Aktif' : 'Nonaktif';
    elements.masterBadge.classList.toggle('state-tag-on', overallActive);
    elements.masterBadge.classList.toggle('state-tag-off', !overallActive);

    if (!scrollOn) {
      elements.scrollHint.textContent = 'Auto Scroll sedang dimatikan. Video diputar normal.';
    } else if (activePlatforms === 0) {
      elements.scrollHint.textContent = 'Pilih minimal satu platform di bawah agar auto scroll berjalan.';
    } else {
      elements.scrollHint.textContent = 'Gulir otomatis ke video berikutnya saat pemutaran selesai.';
    }

    if (!likeOn) {
      elements.likeHint.textContent = 'Nonaktif. Video berpindah tanpa menekan tombol Like.';
    } else if (!overallActive) {
      elements.likeHint.textContent = 'Siap aktif saat Auto Scroll dan platform dinyalakan.';
    } else {
      elements.likeHint.textContent = 'Tekan Like otomatis sebelum pindah jika video belum disukai.';
    }

    elements.platformsSummary.textContent = activePlatforms + ' dari 3 aktif';
  }

  function setStatusView(kind, message, actionLabel, isPrimary, onAction) {
    elements.statusPanel.classList.remove('is-error', 'is-ready');
    if (kind === 'error') {
      elements.statusPanel.classList.add('is-error');
    } else if (kind === 'ready') {
      elements.statusPanel.classList.add('is-ready');
    }

    elements.statusMessage.textContent = message;
    currentActionHandler = typeof onAction === 'function' ? onAction : null;

    if (actionLabel && currentActionHandler) {
      elements.statusActionBtn.textContent = actionLabel;
      elements.statusActionBtn.classList.toggle('is-primary', Boolean(isPrimary));
      elements.statusActions.hidden = false;
    } else {
      elements.statusActions.hidden = true;
      elements.statusActionBtn.textContent = '';
    }
  }

  function queryActiveTab() {
    return new Promise((resolve, reject) => {
      if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.tabs.query) {
        reject(new Error('API tab browser tidak tersedia.'));
        return;
      }
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(tabs && tabs.length > 0 ? tabs[0] : null);
      });
    });
  }

  function sendTabStatusRequest(tabId) {
    return new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(tabId, { type: 'STUBLEAU_GET_STATUS' }, (response) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(response || null);
      });
    });
  }

  function formatPlatformStatus(platformLabel, status) {
    if (!status || !status.hasVideo) {
      return platformLabel + ': menunggu pemutar video siap.';
    }
    const playback = status.videoPaused ? 'Video dijeda' : 'Memantau pemutaran';
    let likeInfo = 'tombol Like belum terbaca';
    if (status.likeState === 'liked') {
      likeInfo = 'video sudah di-like';
    } else if (status.likeState === 'unliked') {
      likeInfo = 'belum di-like';
    }
    return platformLabel + ': ' + playback + ' (' + likeInfo + ').';
  }

  function inspectActiveTab() {
    setStatusView('loading', 'Memeriksa status tab aktif...', null, false, null);

    return queryActiveTab()
      .then((tab) => {
        const url = tab ? tab.url : '';
        const platform = Settings.detectPlatformFromUrl(url);

        if (!platform) {
          const site = Settings.detectHostSite(url);
          const target = Settings.PLATFORM_INFO[site] || Settings.PLATFORM_INFO.youtube;
          setStatusView(
            'empty',
            'Buka YouTube Shorts, Facebook Reels, atau Instagram Reels untuk menjalankan auto scroll.',
            'Buka ' + target.label,
            true,
            () => {
              chrome.tabs.create({ url: target.defaultUrl });
            }
          );
          return;
        }

        const info = Settings.PLATFORM_INFO[platform];
        if (!Settings.isPlatformEnabled(currentSettings, platform)) {
          setStatusView(
            'empty',
            'Tab berada di ' + info.label + ', tetapi sakelar platform ini sedang nonaktif.',
            'Aktifkan ' + info.label,
            true,
            () => {
              handleToggle(info.settingKey);
            }
          );
          return;
        }

        if (!currentSettings.autoScrollEnabled) {
          setStatusView(
            'empty',
            'Tab berada di ' + info.label + '. Nyalakan Auto Scroll di atas untuk memulai.',
            'Nyalakan Auto Scroll',
            true,
            () => {
              handleToggle('autoScrollEnabled');
            }
          );
          return;
        }

        return sendTabStatusRequest(tab.id)
          .then((status) => {
            setStatusView(
              'ready',
              formatPlatformStatus(info.label, status),
              'Perbarui status',
              false,
              () => {
                inspectActiveTab();
              }
            );
          })
          .catch(() => {
            setStatusView(
              'error',
              'Tab ' + info.label + ' terbuka sebelum ekstensi aktif. Muat ulang tab untuk menghubungkan.',
              'Muat ulang tab',
              true,
              () => {
                chrome.tabs.reload(tab.id, {}, () => {
                  setTimeout(inspectActiveTab, 700);
                });
              }
            );
          });
      })
      .catch((err) => {
        setStatusView(
          'error',
          'Gagal membaca tab aktif: ' + (err && err.message ? err.message : 'kesalahan tidak diketahui.'),
          'Coba lagi',
          false,
          () => {
            initializePopup();
          }
        );
      });
  }

  function handleToggle(key) {
    if (isSaving) {
      return;
    }
    isSaving = true;
    renderSettings();

    const nextValue = !currentSettings[key];
    Settings.saveSettings({ [key]: nextValue })
      .then((saved) => {
        currentSettings = saved;
        isSaving = false;
        renderSettings();
        return inspectActiveTab();
      })
      .catch((err) => {
        isSaving = false;
        renderSettings();
        setStatusView(
          'error',
          'Gagal menyimpan pengaturan: ' + (err && err.message ? err.message : 'coba lagi.'),
          'Coba lagi',
          false,
          () => {
            initializePopup();
          }
        );
      });
  }

  function initializePopup() {
    for (const binding of SWITCH_BINDINGS) {
      binding.el.disabled = true;
    }
    setStatusView('loading', 'Memuat pengaturan dan status tab...', null, false, null);

    Settings.loadSettings()
      .then((loaded) => {
        currentSettings = loaded;
        renderSettings();
        return inspectActiveTab();
      })
      .catch((err) => {
        elements.masterBadge.textContent = 'Error';
        setStatusView(
          'error',
          'Gagal memuat pengaturan: ' + (err && err.message ? err.message : 'penyimpanan bermasalah.'),
          'Coba lagi',
          true,
          () => {
            initializePopup();
          }
        );
      });
  }

  for (const binding of SWITCH_BINDINGS) {
    binding.el.addEventListener('click', () => handleToggle(binding.key));
  }

  elements.statusActionBtn.addEventListener('click', () => {
    if (currentActionHandler) {
      currentActionHandler();
    }
  });

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes[Settings.STORAGE_KEY]) {
        return;
      }
      currentSettings = Settings.normalizeSettings(changes[Settings.STORAGE_KEY].newValue);
      renderSettings();
    });
  }

  initializePopup();
})();
