/**
 * AppSettings.js
 * Canonical global settings store for all modules/pages.
 *
 * Responsibilities:
 * - Load cached settings immediately on startup
 * - Namespace cache per user to avoid cross-account bleed
 * - Fetch backend settings as soon as auth is available
 * - Apply theme/privacy/notification/chat/call settings globally
 * - Notify all subscribers and frames on every change
 * - Mirror settings to legacy caches that older modules still read
 */

(function (global) {
    'use strict';

    if (global.AppSettings) {
        return;
    }

    const STORAGE_PREFIX = 'app_settings_global';
    const LAST_USER_KEY = 'app_settings_last_user';
    const LEGACY_CACHE_KEY = 'knecta_settings_cache';
    const BROADCAST_CHANNEL = 'app_settings_global';
    const DEBUG_FLAG_KEY = 'app_settings_debug';
    const VERSION = '2.0.0';

    const DEFAULTS = {
        appearance: {
            theme: 'light',
            accentColor: '#4F46E5',
            fontSize: 16,
            reduceMotion: false,
            language: 'en',
            timeFormat: '12h',
            dateFormat: 'mm/dd/yyyy',
            moodColorScheme: 'vibrant',
            moodAnimation: true
        },
        notifications: {
            enabled: true,
            messageNotifications: true,
            groupNotifications: true,
            friendRequestNotifications: true,
            callNotifications: true,
            statusNotifications: true,
            moodNotifications: true,
            notificationSound: true,
            notificationVibration: true,
            popupNotifications: true,
            doNotDisturb: false
        },
        privacy: {
            whoCanAddMe: 'friendsOfFriends',
            readReceipts: true,
            typingIndicators: true,
            messageForwarding: true,
            contactDiscovery: true,
            lastSeen: 'everyone',
            onlineStatus: true,
            profileVisibility: 'everyone',
            photoVisibility: 'everyone',
            statusVisibility: 'everyone'
        },
        chat: {
            wallpaper: 'default',
            enterKeySends: false,
            mediaDownload: 'wifi',
            saveMedia: false,
            messageHistory: 'forever',
            disappearingMessages: 'off',
            fontSize: 'medium',
            autoDownloadMedia: true,
            bubbleStyle: 'default',
            aiFeatures: {
                smartReplies: true,
                messageTranslation: false,
                chatSummarization: false,
                spamDetection: true
            }
        },
        friends: {
            discoverByPhone: true,
            discoverByEmail: false,
            nearbyDiscovery: false,
            friendSuggestions: true,
            friendCategories: true,
            trustScore: false
        },
        groups: {
            autoJoinGroups: false,
            groupInvitations: 'friends',
            groupPrivacy: 'public',
            groupAnnouncements: true,
            groupMediaDownload: true,
            messageApproval: false,
            keywordFiltering: false,
            groupSpamDetection: true,
            memberWarnings: true
        },
        calls: {
            whoCanCallMe: 'friends',
            callVerification: false,
            ringtone: 'default',
            callVibration: true,
            autoAnswer: false,
            autoReject: false,
            speakerDefault: false,
            videoQuality: 'auto',
            microphoneDefault: 'default',
            cameraDefault: 'front',
            noiseCancellation: true,
            echoCancellation: true,
            liveReactions: true,
            inCallChat: true
        },
        status: {
            visibility: 'everyone',
            autoDownloadMedia: true,
            moodAutoShare: false
        },
        // FIX (SESSION-TIMEOUT-OFF-DEFAULT): this module had no 'security'
        // section at all, so window.AppSettings.get('security.sessionTimeout')
        // (read by js/settings-ui.local-first.patch.js's injectSessionTimeoutOff)
        // always returned undefined for a brand-new user, regardless of what
        // the older SettingsState/DEFAULT_SETTINGS system (settings-ui.js,
        // settings-core.js) had it set to. Mirrors that system's shape/default
        // so both settings sources agree.
        security: {
            twoFactorAuth: false,
            loginNotifications: true,
            sessionTimeout: 'off',
            changePassword: false
        },
        account: {
            displayName: 'User',
            username: 'user',
            bio: "Hello! I'm using Necpra",
            profileVisibility: 'everyone',
            photoVisibility: 'everyone',
            lastSeen: 'everyone',
            onlineStatus: true
        },
        advanced: {
            offlineMode: true,
            lowBandwidth: false,
            debugMode: false,
            dataSaver: false,
            syncEnabled: true
        }
    };

    let _data = clone(DEFAULTS);
    let _subscribers = [];
    let _broadcast = null;
    let _activeUserId = 'guest';

    /* PRE-BOOT BROADCAST BUFFER
       ──────────────────────────────────────────────────────────────────────
       ROOT CAUSE: setupBroadcast() -- the thing that subscribes this frame
       to live settings changes from other frames -- was only ever called
       from inside boot(), which itself waits for this document's own
       DOMContentLoaded. Every module here (chat, friend, group, status,
       settings) lives in its own iframe with its own independent parse/load
       time. BroadcastChannel messages sent before a listener subscribes are
       not queued by the browser -- they're simply lost to that receiver.
       So a setting changed while a heavier iframe was still mid-load never
       arrived there; that frame kept showing the old value until the user
       left and re-entered it, forcing a fresh boot() that happened to pick
       up the by-then-updated localStorage cache. Theme never had this gap
       because theme.engine.js runs synchronously in <head>, not behind
       DOMContentLoaded -- which is why theme "worked" and little else did.
       Fix: subscribe to the real channel immediately, at script parse time,
       independent of boot(). Anything received before boot() has resolved
       this frame's identity and loaded its base _data is buffered rather
       than dropped, and is replayed (through the normal set()/merge() path)
       the moment boot() is ready for it, below. */
    let _preBootQueue = [];
    let _preBootChannel = null;
    try {
        if (typeof BroadcastChannel !== 'undefined') {
            _preBootChannel = new BroadcastChannel(BROADCAST_CHANNEL);
            _preBootChannel.onmessage = function (event) {
                const message = event.data || {};
                if (message.source === 'AppSettings') _preBootQueue.push(message);
            };
        }
    } catch (_) {}
    let _serverSyncPromise = null;
    let _lastServerSyncAt = 0;
    let _lastServerSyncUser = null;
    let _readyResolve;
    const _ready = new Promise((resolve) => { _readyResolve = resolve; });
    let _notificationProxyInstalled = false;
    let _callAudioProxyInstalled = false;
    let _settingsServiceBridgeInstalled = false;
    let _showNotificationImpl = null;
    let _playOutgoingRingImpl = null;
    let _playIncomingRingImpl = null;
    let _legacySettingsCallbacks = {};
    const _warnedKeys = new Set();

    function clone(value) {
        try {
            return JSON.parse(JSON.stringify(value));
        } catch (_) {
            return value;
        }
    }

    function isDebugEnabled() {
        try {
            return global.__APP_SETTINGS_DEBUG__ === true
                || global.localStorage?.getItem(DEBUG_FLAG_KEY) === '1';
        } catch (_) {
            return global.__APP_SETTINGS_DEBUG__ === true;
        }
    }

    function debugLog() {
        if (!isDebugEnabled()) return;
        console.log.apply(console, arguments);
    }

    function debugWarn() {
        if (!isDebugEnabled()) return;
        console.warn.apply(console, arguments);
    }

    function warnOnce(key) {
        if (_warnedKeys.has(key)) return;
        _warnedKeys.add(key);
        console.warn.apply(console, Array.prototype.slice.call(arguments, 1));
    }

    function isEqual(left, right) {
        try {
            return JSON.stringify(left) === JSON.stringify(right);
        } catch (_) {
            return left === right;
        }
    }

    function isObject(value) {
        return !!value && typeof value === 'object' && !Array.isArray(value);
    }

    function mergeDeep(target, source) {
        if (!isObject(source)) return clone(target);
        const base = isObject(target) ? clone(target) : {};
        Object.keys(source).forEach((key) => {
            const incoming = source[key];
            if (isObject(incoming) && isObject(base[key])) {
                base[key] = mergeDeep(base[key], incoming);
            } else if (incoming !== undefined) {
                base[key] = clone(incoming);
            }
        });
        return base;
    }

    function getByPath(obj, path) {
        if (!path) return obj;
        return String(path).split('.').reduce((current, key) => (
            current != null && typeof current === 'object' ? current[key] : undefined
        ), obj);
    }

    function setByPath(obj, path, value) {
        const keys = String(path).split('.');
        let cursor = obj;
        for (let i = 0; i < keys.length - 1; i += 1) {
            const key = keys[i];
            if (!isObject(cursor[key])) cursor[key] = {};
            cursor = cursor[key];
        }
        cursor[keys[keys.length - 1]] = value;
    }

    function createFallbackNotification(message, type, duration) {
        try {
            if (!document || !document.body) return null;

            let container = document.getElementById('notification-container');
            if (!container) {
                container = document.createElement('div');
                container.id = 'notification-container';
                container.style.cssText = [
                    'position:fixed',
                    'top:20px',
                    'right:20px',
                    'z-index:9999',
                    'max-width:400px',
                    'display:flex',
                    'flex-direction:column',
                    'gap:10px'
                ].join(';');
                document.body.appendChild(container);
            }

            const notification = document.createElement('div');
            const background = type === 'error'
                ? '#f87171'
                : type === 'success'
                    ? '#10b981'
                    : type === 'warning'
                        ? '#f59e0b'
                        : '#3b82f6';

            notification.className = `notification notification-${type || 'info'}`;
            notification.style.cssText = [
                `background:${background}`,
                'color:white',
                'padding:12px 16px',
                'border-radius:8px',
                'box-shadow:0 4px 6px rgba(0,0,0,0.15)',
                'display:flex',
                'align-items:center',
                'justify-content:space-between',
                'gap:12px'
            ].join(';');
            notification.innerHTML = `
                <span>${String(message || '')}</span>
                <button type="button" style="background:transparent;border:none;color:white;cursor:pointer;font-size:18px;">&times;</button>
            `;

            const close = function () {
                if (notification.parentNode) notification.remove();
            };

            container.appendChild(notification);
            const button = notification.querySelector('button');
            if (button) button.addEventListener('click', close);

            if (duration > 0) {
                setTimeout(close, duration);
            }

            return notification;
        } catch (error) {
            debugWarn('[AppSettings] Fallback notification failed:', error.message);
            return null;
        }
    }

    function notificationsEnabled() {
        return _data.notifications?.enabled !== false && _data.notifications?.popupNotifications !== false;
    }

    function notificationSoundsEnabled() {
        return _data.notifications?.enabled !== false
            && _data.notifications?.notificationSound !== false;
    }

    function callAudioEnabled() {
        return notificationSoundsEnabled()
            && _data.notifications?.callNotifications !== false
            && _data.calls?.ringtone !== 'none'
            && _data.calls?.ringtone !== 'silent';
    }

    function stopManagedAudio() {
        ['_callerRingtone', '_incomingRingtone'].forEach((key) => {
            try {
                const audio = global[key];
                if (audio && typeof audio.pause === 'function') {
                    audio.pause();
                    if (typeof audio.currentTime === 'number') {
                        audio.currentTime = 0;
                    }
                }
                global[key] = null;
            } catch (_) {}
        });
    }

    function installNotificationProxy() {
        if (_notificationProxyInstalled) return;

        const wrappedShowNotification = function (message, type, duration) {
            if (!notificationsEnabled()) {
                return null;
            }

            if (_showNotificationImpl) {
                try {
                    return _showNotificationImpl(message, type, duration);
                } catch (error) {
                    console.warn('[AppSettings] Notification delegate failed:', error.message);
                }
            }

            return createFallbackNotification(message, type || 'info', duration || 5000);
        };

        try {
            if (typeof global.showNotification === 'function') {
                _showNotificationImpl = global.showNotification.bind(global);
            }

            const descriptor = Object.getOwnPropertyDescriptor(global, 'showNotification');
            if (descriptor && descriptor.configurable === false) {
                try {
                    global.showNotification = wrappedShowNotification;
                    _notificationProxyInstalled = global.showNotification === wrappedShowNotification;
                    return;
                } catch (_) {
                    _notificationProxyInstalled = false;
                    return;
                }
            }

            Object.defineProperty(global, 'showNotification', {
                configurable: true,
                enumerable: true,
                get() {
                    return wrappedShowNotification;
                },
                set(fn) {
                    if (fn === wrappedShowNotification) return;
                    _showNotificationImpl = typeof fn === 'function' ? fn.bind(global) : null;
                }
            });

            _notificationProxyInstalled = true;
        } catch (error) {
            debugWarn('[AppSettings] Notification proxy install failed:', error.message);
        }
    }

    function installCallAudioProxy() {
        if (_callAudioProxyInstalled) return;

        const wrappedOutgoing = function () {
            if (!callAudioEnabled()) {
                stopManagedAudio();
                return null;
            }
            return _playOutgoingRingImpl ? _playOutgoingRingImpl.apply(global, arguments) : null;
        };

        const wrappedIncoming = function () {
            if (!callAudioEnabled()) {
                stopManagedAudio();
                return null;
            }
            return _playIncomingRingImpl ? _playIncomingRingImpl.apply(global, arguments) : null;
        };

        try {
            if (typeof global._playOutgoingRing === 'function') {
                _playOutgoingRingImpl = global._playOutgoingRing.bind(global);
            }
            if (typeof global._playIncomingRing === 'function') {
                _playIncomingRingImpl = global._playIncomingRing.bind(global);
            }

            Object.defineProperty(global, '_playOutgoingRing', {
                configurable: true,
                enumerable: true,
                get() {
                    return wrappedOutgoing;
                },
                set(fn) {
                    if (fn === wrappedOutgoing) return;
                    _playOutgoingRingImpl = typeof fn === 'function' ? fn.bind(global) : null;
                }
            });

            Object.defineProperty(global, '_playIncomingRing', {
                configurable: true,
                enumerable: true,
                get() {
                    return wrappedIncoming;
                },
                set(fn) {
                    if (fn === wrappedIncoming) return;
                    _playIncomingRingImpl = typeof fn === 'function' ? fn.bind(global) : null;
                }
            });

            _callAudioProxyInstalled = true;
        } catch (error) {
            console.warn('[AppSettings] Call audio proxy install failed:', error.message);
        }
    }

    function toLegacySettingsServiceShape(settings) {
        return {
            theme: settings.appearance?.theme || 'light',
            language: settings.appearance?.language || 'en',
            accentColor: settings.appearance?.accentColor || '#4F46E5',
            fontSize: settings.appearance?.fontSize || 16,
            notifications: settings.notifications?.messageNotifications !== false,
            soundEnabled: settings.notifications?.notificationSound !== false,
            popupNotifications: settings.notifications?.popupNotifications !== false,
            wallpaper: settings.chat?.wallpaper || 'default',
            privacy: clone(settings.privacy || {}),
            syncEnabled: settings.advanced?.syncEnabled !== false,
            appearance: clone(settings.appearance || {}),
            chat: clone(settings.chat || {}),
            calls: clone(settings.calls || {}),
            groups: clone(settings.groups || {}),
            status: clone(settings.status || {}),
            account: clone(settings.account || {}),
            advanced: clone(settings.advanced || {})
        };
    }

    function resolveLegacySetting(key) {
        const legacy = toLegacySettingsServiceShape(_data);
        if (!key) return clone(legacy);
        if (Object.prototype.hasOwnProperty.call(legacy, key)) return clone(legacy[key]);
        return clone(getByPath(_data, key));
    }

    function notifyLegacySettingsCallbacks() {
        const payload = toLegacySettingsServiceShape(_data);
        Object.entries(_legacySettingsCallbacks).forEach(([name, callback]) => {
            if (typeof callback !== 'function') return;
            try {
                callback(clone(payload));
            } catch (error) {
                console.warn('[AppSettings] Legacy settings callback failed:', name, error.message);
            }
        });
    }

    function installSettingsServiceBridge() {
        if (!_settingsServiceBridgeInstalled && global._settingsCallbacks && typeof global._settingsCallbacks === 'object') {
            _legacySettingsCallbacks = Object.assign({}, global._settingsCallbacks);
        }

        const target = global.SETTINGS_SERVICE && typeof global.SETTINGS_SERVICE === 'object'
            ? global.SETTINGS_SERVICE
            : {};

        try {
            Object.defineProperty(target, 'current', {
                configurable: true,
                enumerable: true,
                get() {
                    return toLegacySettingsServiceShape(_data);
                }
            });
        } catch (_) {
            target.current = toLegacySettingsServiceShape(_data);
        }

        target.applyTheme = function () {
            applyToDOM(_data);
            return _data.appearance?.theme || 'light';
        };

        target.getSetting = function (key) {
            return resolveLegacySetting(key);
        };

        target.clearUserSettings = function () {
            try {
                localStorage.removeItem('necpa_settings');
            } catch (_) {}
            AppSettings.reset();
        };

        target.registerPageCallback = function (name, callback) {
            if (typeof callback !== 'function') return function noop() {};
            const callbackName = name || `callback_${Date.now()}`;
            _legacySettingsCallbacks[callbackName] = callback;
            try {
                callback(clone(toLegacySettingsServiceShape(_data)));
            } catch (_) {}
            global._settingsCallbacks = _legacySettingsCallbacks;
            return function unregisterCallback() {
                delete _legacySettingsCallbacks[callbackName];
                global._settingsCallbacks = _legacySettingsCallbacks;
            };
        };

        global.SETTINGS_SERVICE = target;
        global._settingsCallbacks = _legacySettingsCallbacks;
        _settingsServiceBridgeInstalled = true;
    }

    function normalizeFontSizeLabel(value) {
        if (value === 'small' || value === 'medium' || value === 'large') return value;
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return 'medium';
        if (numeric <= 14) return 'small';
        if (numeric >= 18) return 'large';
        return 'medium';
    }

    const LEGACY_TWINS = {
        'notifications.notificationSound': 'ringtone_enabled',
        'notifications.enabled': 'notification_enabled',
        'privacy.readReceipts': 'read_receipts',
        'chat.autoDownloadMedia': 'auto_download_media'
    };

    function normalizeIncomingSettings(raw) {
        const merged = mergeDeep(DEFAULTS, raw || {});
        const theme = merged.appearance?.theme || raw?.theme || 'light';
        const language = merged.appearance?.language || raw?.language || 'en';
        const fontLabel = normalizeFontSizeLabel(
            merged.chat?.fontSize || raw?.font_size || merged.chat_settings?.font_size || merged.appearance?.fontSize
        );
        const wallpaper = merged.chat?.wallpaper || raw?.wallpaper || merged.chat_settings?.wallpaper || 'default';
        const lastSeen = merged.privacy?.lastSeen || raw?.privacy_last_seen || 'everyone';
        const photoVisibility = merged.privacy?.photoVisibility || raw?.privacy_profile_photo || merged.privacy?.profileVisibility || 'everyone';
        const statusVisibility = merged.privacy?.statusVisibility || raw?.privacy_status || 'everyone';
        const notificationsEnabled = raw?.notification_enabled !== false && merged.notifications?.enabled !== false;
        const ringtoneEnabled = raw?.ringtone_enabled !== false && merged.notifications?.notificationSound !== false;
        const readReceipts = raw?.read_receipts !== false && merged.privacy?.readReceipts !== false;
        const autoDownloadMedia = raw?.auto_download_media !== false && merged.chat?.autoDownloadMedia !== false;

        return mergeDeep(merged, {
            appearance: {
                theme,
                language,
                fontSize: fontLabel === 'small' ? 14 : fontLabel === 'large' ? 18 : 16
            },
            notifications: {
                enabled: notificationsEnabled,
                messageNotifications: notificationsEnabled && merged.notifications?.messageNotifications !== false,
                groupNotifications: notificationsEnabled && merged.notifications?.groupNotifications !== false,
                friendRequestNotifications: notificationsEnabled && merged.notifications?.friendRequestNotifications !== false,
                callNotifications: notificationsEnabled && merged.notifications?.callNotifications !== false,
                statusNotifications: notificationsEnabled && merged.notifications?.statusNotifications !== false,
                moodNotifications: notificationsEnabled && merged.notifications?.moodNotifications !== false,
                notificationSound: ringtoneEnabled,
                popupNotifications: notificationsEnabled && merged.notifications?.popupNotifications !== false
            },
            privacy: {
                lastSeen,
                photoVisibility,
                profileVisibility: merged.privacy?.profileVisibility || photoVisibility,
                statusVisibility,
                readReceipts
            },
            chat: {
                wallpaper,
                fontSize: fontLabel,
                autoDownloadMedia,
                mediaDownload: autoDownloadMedia ? (merged.chat?.mediaDownload || 'wifi') : 'never',
                bubbleStyle: merged.chat?.bubbleStyle || merged.chat_settings?.bubble_style || 'default',
                enterKeySends: merged.chat?.enterKeySends === true || merged.chat_settings?.enter_to_send === true
            },
            calls: {
                ringtone: merged.calls?.ringtone || merged.call_settings?.ringtone || 'default',
                callVibration: merged.calls?.callVibration !== false && merged.call_settings?.vibration !== false,
                speakerDefault: merged.calls?.speakerDefault === true || merged.call_settings?.speaker_default === true,
                videoQuality: merged.calls?.videoQuality || merged.call_settings?.video_quality || 'auto',
                microphoneDefault: merged.calls?.microphoneDefault || merged.call_settings?.microphone_default || 'default',
                noiseCancellation: merged.calls?.noiseCancellation !== false && merged.call_settings?.noise_cancellation !== false,
                echoCancellation: merged.calls?.echoCancellation !== false && merged.call_settings?.echo_cancellation !== false
            },
            status: {
                visibility: statusVisibility,
                autoDownloadMedia
            },
            account: {
                profileVisibility: merged.account?.profileVisibility || photoVisibility,
                photoVisibility,
                lastSeen
            },
            advanced: {
                syncEnabled: merged.advanced?.syncEnabled !== false && raw?.syncEnabled !== false
            },
            theme,
            language,
            notification_enabled: notificationsEnabled,
            ringtone_enabled: ringtoneEnabled,
            dark_mode: theme === 'dark',
            privacy_last_seen: lastSeen,
            privacy_profile_photo: photoVisibility,
            privacy_status: statusVisibility,
            read_receipts: readReceipts,
            auto_download_media: autoDownloadMedia,
            font_size: fontLabel,
            wallpaper,
            syncEnabled: merged.advanced?.syncEnabled !== false && raw?.syncEnabled !== false
        });
    }

    function storageKeyForUser(userId) {
        return `${STORAGE_PREFIX}:${String(userId || 'guest')}`;
    }

    function toLocalStoreShape(settings) {
        return {
            userId: _activeUserId,
            theme: settings.appearance?.theme || 'light',
            language: settings.appearance?.language || 'en',
            notifications: {
                messages: settings.notifications?.messageNotifications !== false,
                calls: settings.notifications?.callNotifications !== false,
                groups: settings.notifications?.groupNotifications !== false
            },
            privacy: {
                lastSeen: settings.privacy?.lastSeen || 'everyone',
                readReceipts: settings.privacy?.readReceipts !== false,
                statusVisibility: settings.privacy?.statusVisibility || 'everyone'
            },
            chat: {
                autoDownloadMedia: settings.chat?.autoDownloadMedia !== false,
                fontSize: settings.chat?.fontSize || 'medium',
                enterKeySends: settings.chat?.enterKeySends === true
            },
            syncEnabled: settings.advanced?.syncEnabled !== false,
            updatedAt: new Date().toISOString()
        };
    }

    // BUGFIX (QuotaExceededError: Setting the value of 'app_settings_global:2'
    // exceeded the quota): when a user picks a new avatar or cover photo,
    // settings-ui.js stores the raw base64 data: URL straight into
    // profile.photoUrl / profile.coverPhotoUrl (see savePhoto/saveCoverPhoto
    // in settings-ui.js). A single photo can be several MB as base64, and
    // persist() used to write the ENTIRE _data blob into localStorage under
    // FOUR separate keys on every single settings change (storageKeyForUser,
    // LEGACY_CACHE_KEY, and 'kyn_app_settings', each wrapping a full copy of
    // _data) — so one photo pick could multiply into 10-20MB+ of localStorage
    // writes and blow the ~5-10MB per-origin quota almost immediately. That
    // then broke ALL subsequent settings persistence (not just the photo),
    // because every future persist() call kept re-throwing on the same
    // oversized keys. The actual photo itself is (and always was) sent to
    // the backend separately via the normal settings PUT/update API call —
    // localStorage here is only a fast-read local cache, so it never needed
    // to hold the raw image bytes at all. This helper deep-clones _data and
    // replaces any base64 data: URL with a small placeholder before the
    // cache is written, so the local cache stays tiny while the real image
    // data still round-trips through the backend as before.
    function stripLargeDataUrisForCache(value) {
        if (typeof value === 'string') {
            return (value.length > 2048 && value.slice(0, 5) === 'data:')
                ? ''  /* FIX: was the literal '__CACHED_ELSEWHERE__', which got requested as an image URL (404) */
                : value;
        }
        if (Array.isArray(value)) {
            return value.map(stripLargeDataUrisForCache);
        }
        if (value && typeof value === 'object') {
            const out = {};
            for (const key in value) {
                if (Object.prototype.hasOwnProperty.call(value, key)) {
                    out[key] = stripLargeDataUrisForCache(value[key]);
                }
            }
            return out;
        }
        return value;
    }

    function persist() {
        const cacheableData = stripLargeDataUrisForCache(_data);
        const payload = {
            version: VERSION,
            userId: _activeUserId,
            updatedAt: Date.now(),
            data: cacheableData
        };

        try {
            localStorage.setItem(storageKeyForUser(_activeUserId), JSON.stringify(payload));
            localStorage.setItem(LAST_USER_KEY, String(_activeUserId));
            localStorage.setItem(LEGACY_CACHE_KEY, JSON.stringify(payload));
            // FIX-009: Write canonical key so all iframes can read settings on init
            // without waiting for postMessage/BroadcastChannel delivery
            localStorage.setItem('kyn_app_settings', JSON.stringify(cacheableData));
        } catch (error) {
            console.warn('[AppSettings] Failed to persist cache:', error.message);
        }

        // FIX-009: Dispatch CustomEvent for same-tab iframes (BroadcastChannel covers other tabs)
        try {
            global.dispatchEvent(new CustomEvent('kyn:settings:changed', { detail: _data }));
        } catch (_) {}

        try {
            if (global.LocalStoreSettings && typeof global.LocalStoreSettings.merge === 'function') {
                global.LocalStoreSettings.merge(toLocalStoreShape(_data));
            }
        } catch (error) {
            console.warn('[AppSettings] LocalStoreSettings sync failed:', error.message);
        }
    }

    function loadFromStorage(userId) {
        const candidates = [
            storageKeyForUser(userId),
            storageKeyForUser(localStorage.getItem(LAST_USER_KEY) || 'guest'),
            LEGACY_CACHE_KEY
        ];

        for (let i = 0; i < candidates.length; i += 1) {
            const key = candidates[i];
            if (!key) continue;
            try {
                const raw = localStorage.getItem(key);
                if (!raw) continue;
                const parsed = JSON.parse(raw);
                const data = parsed?.data || parsed;
                if (data && typeof data === 'object') {
                    return normalizeIncomingSettings(data);
                }
            } catch (_) {}
        }

        return clone(DEFAULTS);
    }

    function readAuthSnapshot() {
        let userId = null;
        let token = global.__kynToken || global.__accessToken || null;

        try {
            const auth = localStorage.getItem('kynecta_auth');
            if (auth) {
                const parsed = JSON.parse(auth);
                userId = parsed?.userId || parsed?.user?.id || userId;
                token = parsed?.token || token;
            }
        } catch (_) {}

        if (!token) {
            try {
                token = localStorage.getItem('authToken')
                    || localStorage.getItem('token')
                    || localStorage.getItem('necpa_token')
                    || localStorage.getItem('accessToken')
                    || null;
            } catch (_) {}
        }

        if (!userId) {
            try {
                const userRaw = localStorage.getItem('user') || localStorage.getItem('user_data');
                if (userRaw) {
                    const parsedUser = JSON.parse(userRaw);
                    userId = parsedUser?.id || parsedUser?.userId || null;
                }
            } catch (_) {}
        }

        return {
            userId: String(userId || 'guest'),
            token: token || null
        };
    }

    function normalizeApiBase(baseUrl) {
        return String(baseUrl || '').replace(/\/+$/, '');
    }

    function resolveSettingsApiBase() {
        const candidates = [
            function () { return typeof global.__getApiBase === 'function' ? global.__getApiBase() : ''; },
            function () { return typeof global.parent?.__getApiBase === 'function' ? global.parent.__getApiBase() : ''; },
            function () { return global.__API_GATEWAY?.baseUrl || ''; },
            function () { return global.parent?.__API_GATEWAY?.baseUrl || ''; },
            function () { return global.API_CONFIG?.baseUrl || ''; },
            function () { return global.parent?.API_CONFIG?.baseUrl || ''; },
            function () { return global.API_BASE_URL || ''; },
            function () { return global.parent?.API_BASE_URL || ''; },
            function () {
                if (!global.location) return '';
                return /^(localhost|127\.0\.0\.1)$/i.test(global.location.hostname)
                    ? 'http://localhost:4000/api'
                    : '';
            }
        ];

        for (let i = 0; i < candidates.length; i += 1) {
            try {
                const candidate = normalizeApiBase(candidates[i]());
                if (candidate) return candidate;
            } catch (_) {}
        }

        return '/api';
    }

    function getSettingsEndpoint() {
        return `${resolveSettingsApiBase()}/settings`;
    }

    function applyToDOM(settings) {
        try {
            const root = document.documentElement;
            // Theme/font-size/critical-CSS-var painting + persistence now
            // goes through the single canonical engine (js/theme.engine.js
            // / window.ThemeManager) instead of this function keeping its
            // own copy — that duplication (a third private dark palette
            // here, #111b21, different again from the other two files'
            // #0f172a and #1a1a1a) was one of the sources of the theme
            // "sparking" bug. This function still owns everything
            // ThemeManager doesn't know about: language, reduce-motion, the
            // --surface/--accent/--border aliasing below, and every
            // notification/privacy/chat/calls/groups/status data-attribute.
            const theme = window.ThemeManager
                ? window.ThemeManager.setTheme(settings.appearance?.theme)
                : (settings.appearance?.theme === 'dark' ? 'dark' : 'light');
            if (window.ThemeManager && settings.appearance?.fontSize) {
                window.ThemeManager.setFontSize(settings.appearance.fontSize);
            }
            if (window.ThemeManager && settings.appearance?.accentColor) {
                window.ThemeManager.setAccentColor(settings.appearance.accentColor);
            }

            root.setAttribute('data-theme-preference', theme);
            root.setAttribute('lang', settings.appearance?.language || 'en');
            root.classList.toggle('reduce-motion', !!settings.appearance?.reduceMotion);

            if (!window.ThemeManager) {
                // Fallback only if theme.engine.js somehow failed to load.
                root.classList.remove('theme-light', 'theme-dark', 'theme-auto');
                root.classList.add(`theme-${theme}`);
                root.classList.toggle('dark-theme', theme === 'dark');
                root.setAttribute('data-theme', theme);
                root.style.fontSize = `${settings.appearance?.fontSize || 16}px`;
                root.style.setProperty('--base-font-size', `${settings.appearance?.fontSize || 16}px`);
                root.style.setProperty('--primary-color', settings.appearance?.accentColor || '#4F46E5');
                try {
                    (window.ThemeManager ? window.ThemeManager.setTheme(theme) : localStorage.setItem('app_theme', theme));
                    localStorage.setItem('app_font_size', String(settings.appearance?.fontSize || 16));
                } catch (_) {}

                if (theme === 'dark') {
                    root.style.setProperty('--bg-color', '#111b21');
                    root.style.setProperty('--text-primary', '#e9edef');
                    root.style.setProperty('--text-secondary', '#8696a0');
                    root.style.setProperty('--card-bg', '#202c33');
                    root.style.setProperty('--border-color', '#2f3b43');
                    root.style.setProperty('--input-bg', '#233138');
                    root.style.setProperty('--hover-bg', '#1f2c33');
                    root.style.setProperty('--kyn-bg-root', '#0f172a');
                    root.style.setProperty('--kyn-bg-chat', '#020617');
                    root.style.setProperty('--kyn-bg-header', '#0f172a');
                    root.style.setProperty('--kyn-text-primary', '#e5e7eb');
                    root.style.setProperty('--kyn-text-secondary', '#9ca3af');
                    root.style.setProperty('--kyn-border', '#374151');
                } else {
                    root.style.setProperty('--bg-color', '#ffffff');
                    root.style.setProperty('--text-primary', '#111b21');
                    root.style.setProperty('--text-secondary', '#667781');
                    root.style.setProperty('--card-bg', '#ffffff');
                    root.style.setProperty('--border-color', '#d1d7db');
                    root.style.setProperty('--input-bg', '#f0f2f5');
                    root.style.setProperty('--hover-bg', '#f5f6f6');
                    root.style.setProperty('--kyn-bg-root', '#ffffff');
                    root.style.setProperty('--kyn-bg-chat', '#efeae2');
                    root.style.setProperty('--kyn-bg-header', '#f0f2f5');
                    root.style.setProperty('--kyn-text-primary', '#111b21');
                    root.style.setProperty('--kyn-text-secondary', '#667781');
                    root.style.setProperty('--kyn-border', '#e9edef');
                }
            } else {
                // ThemeManager already set --bg-color/--card-bg/--border-color/
                // --kyn-*/etc. (see its PALETTES table); --input-bg/--hover-bg
                // aren't part of that shared set, so keep setting those two here.
                if (theme === 'dark') {
                    root.style.setProperty('--input-bg', '#233138');
                    root.style.setProperty('--hover-bg', '#1f2c33');
                } else {
                    root.style.setProperty('--input-bg', '#f0f2f5');
                    root.style.setProperty('--hover-bg', '#f5f6f6');
                }
            }
            // chat.html, admin-calls.html, game.html, index.html) style panels
            // and cards using var(--kyn-bg-modal), var(--kyn-accent-primary) and
            // var(--border, ...) — variable names this function never actually
            // set. Every one of those elements was silently using its
            // hardcoded fallback color forever, regardless of theme, which is
            // why some cards/panels within a module didn't match the rest of
            // the page once dark/light actually started working elsewhere.
            // Alias the real variables under these names so existing var()
            // references resolve correctly without editing every call site.
            root.style.setProperty('--surface', root.style.getPropertyValue('--card-bg'));
            root.style.setProperty('--accent', root.style.getPropertyValue('--primary-color'));
            root.style.setProperty('--border', root.style.getPropertyValue('--border-color'));

            Object.entries(settings.notifications || {}).forEach(([key, value]) => {
                if (typeof value !== 'object') {
                    root.setAttribute(`data-notification-${key}`, String(value));
                }
            });

            Object.entries(settings.privacy || {}).forEach(([key, value]) => {
                if (typeof value !== 'object') {
                    root.setAttribute(`data-privacy-${key}`, String(value));
                }
            });

            Object.entries(settings.chat || {}).forEach(([key, value]) => {
                if (typeof value !== 'object') {
                    root.setAttribute(`data-chat-${key}`, String(value));
                }
            });

            Object.entries(settings.calls || {}).forEach(([key, value]) => {
                if (typeof value !== 'object') {
                    root.setAttribute(`data-calls-${key}`, String(value));
                }
            });

            Object.entries(settings.groups || {}).forEach(([key, value]) => {
                if (typeof value !== 'object') {
                    root.setAttribute(`data-groups-${key}`, String(value));
                }
            });

            Object.entries(settings.status || {}).forEach(([key, value]) => {
                if (typeof value !== 'object') {
                    root.setAttribute(`data-status-${key}`, String(value));
                }
            });

            if (settings.chat?.wallpaper) {
                root.setAttribute('data-chat-wallpaper', settings.chat.wallpaper);
            }

            if (!callAudioEnabled()) {
                stopManagedAudio();
            }
        } catch (error) {
            console.warn('[AppSettings] DOM apply failed:', error.message);
        }
    }

    function syncLegacyStores() {
        installSettingsServiceBridge();

        try {
            if (global.SettingsStore && typeof global.SettingsStore.load === 'function') {
                global.SettingsStore.load();
            }
        } catch (_) {}

        try {
            if (global.NecpaSettingsManager && global.NecpaSettingsManager.currentSettings) {
                global.NecpaSettingsManager.currentSettings = clone(_data);
            }
        } catch (_) {}

        notifyLegacySettingsCallbacks();
    }

    function broadcastMessage(message) {
        if (!_broadcast) return;
        try {
            _broadcast.postMessage({
                ...message,
                userId: _activeUserId,
                source: 'AppSettings',
                timestamp: Date.now()
            });
        } catch (_) {}
    }

    function notifySubscribers(path, value, meta) {
        const snapshot = clone(_data);
        _subscribers.forEach((subscriber) => {
            try {
                if (!subscriber.filter || path === '*' || String(path || '').startsWith(subscriber.filter)) {
                    subscriber.callback(snapshot, path, value, meta || {});
                }
            } catch (error) {
                console.error('[AppSettings] Subscriber error:', error);
            }
        });

        // Only fire appSettingsChanged (and downstream SETTING_CHANGED postMessages)
        // when the change was user-triggered or explicitly flagged. Background loads
        // (server sync, boot, broadcast-receive) should NOT flood the console or
        // cause iframe storm with SETTING_CHANGED messages.
        const source = (meta && meta.source) || '';
        const isUserChange = (meta && meta.userTriggered === true) ||
                             source === 'user-action' ||
                             source === 'ui-save' ||
                             source === 'local-set';
        const isBackgroundLoad = source === 'server-sync' || source === 'broadcast' ||
                                 source === 'boot' || source === 'login-event' ||
                                 source === 'parent-socket-relay' || source === 'merge';

        try {
            global.dispatchEvent(new CustomEvent('appSettingsChanged', {
                detail: {
                    settings: snapshot,
                    path,
                    value,
                    userId: _activeUserId,
                    userTriggered: isUserChange,
                    backgroundLoad: isBackgroundLoad,
                    ...(meta || {})
                }
            }));
        } catch (_) {}
    }

    function setActiveUser(userId) {
        const nextUserId = String(userId || 'guest');
        if (_activeUserId === nextUserId) return;
        _activeUserId = nextUserId;
        _data = loadFromStorage(_activeUserId);
        applyToDOM(_data);
        persist();
        notifySubscribers('*', _data, { reason: 'user-switch' });
        debugLog('[AppSettings] Switched cache namespace to user:', _activeUserId);
    }

    function setupBroadcast() {
        if (typeof BroadcastChannel === 'undefined') return;
        try {
            _broadcast = new BroadcastChannel(BROADCAST_CHANNEL);
            _broadcast.onmessage = function (event) {
                const message = event.data || {};
                if (message.source === 'AppSettings' && message.userId === _activeUserId) {
                    if (message.type === 'set' && message.path) {
                        AppSettings.set(message.path, message.value, { silent: false, skipBroadcast: true, source: 'broadcast' });
                    }
                    if (message.type === 'merge' && message.settings) {
                        AppSettings.merge(message.settings, { silent: false, skipBroadcast: true, source: 'broadcast' });
                    }
                }
            };
        } catch (error) {
            debugWarn('[AppSettings] BroadcastChannel unavailable:', error.message);
        }
    }

    async function fetchServerSettings() {
        const auth = readAuthSnapshot();
        // Bail out silently — no token means we are pre-login or in an iframe that
        // hasn't received the session yet.  Attempting the request would always fail
        // with a 401/500 and flood the console with "Backend settings load failed".
        if (!auth.token || !auth.userId || auth.userId === 'guest') return null;

        setActiveUser(auth.userId);

        const response = await fetch(getSettingsEndpoint(), {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${auth.token}`
            },
            credentials: 'include'
        });

        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(payload?.message || payload?.error || `HTTP ${response.status}`);
        }
        return payload?.data?.settings || payload?.settings || payload?.data || payload || null;
    }

    function setupAuthListeners() {
        const loginHandler = function (event) {
            const detail = event?.detail || {};
            const incomingUserId = detail?.user?.id || detail?.userId || detail?.id || null;
            if (incomingUserId) {
                setActiveUser(incomingUserId);
            }
            if (detail.settings && typeof detail.settings === 'object') {
                AppSettings.merge(detail.settings, { silent: false, source: 'login-event' });
            }
            AppSettings.refreshFromServer({ force: true, reason: 'login-event' }).catch(() => {});
        };

        global.addEventListener('session:ready', loginHandler);
        global.addEventListener('user-login', loginHandler);
        global.addEventListener('user-logged-in', loginHandler);
        global.addEventListener('token:stored', function () {
            AppSettings.refreshFromServer({ force: true, reason: 'token-stored' }).catch(() => {});
        });

        global.addEventListener('user-logout', function () {
            setActiveUser('guest');
        });

        global.addEventListener('storage', function (event) {
            if (event.key === 'kynecta_auth' || event.key === LAST_USER_KEY) {
                const auth = readAuthSnapshot();
                setActiveUser(auth.userId);
                AppSettings.refreshFromServer({ force: true, reason: 'storage-sync' }).catch(() => {});
            }
        });
    }

    function boot() {
        const auth = readAuthSnapshot();
        _activeUserId = auth.userId || 'guest';
        _data = loadFromStorage(_activeUserId);
        // FIX-THEME-BOOT-CONFLICT: js/theme.engine.js already ran synchronously
        // before this script (it's the single source of truth for the
        // resolved theme — see its own header comment) and has already
        // painted the correct theme from its own 'app_theme' key. This
        // module's per-user settings cache (loadFromStorage above) is keyed
        // separately and can be stale or entirely absent right after a
        // fresh login/relogin — a newly-active user id has no per-user
        // cache yet, so loadFromStorage() silently falls back to
        // DEFAULTS.appearance.theme ('light'). applyToDOM() below calls
        // ThemeManager.setTheme(_data.appearance.theme) unconditionally,
        // which would then flip the screen away from the theme that was
        // already correctly showing, until the later refreshFromServer()
        // call corrects it back — this is the "saved theme shows briefly
        // wrong, then flips again" conflict on every fresh reload/relogin.
        // Seed from ThemeManager's already-resolved value instead of
        // overriding it, so this first applyToDOM() call is a no-op for
        // theme and the spurious flip never happens. persist() below then
        // writes this corrected value into the per-user cache too, so it
        // self-heals for next time.
        if (window.ThemeManager && _data && _data.appearance) {
            _data.appearance.theme = window.ThemeManager.getTheme();
        }
        // Same guard for text size: 'app_font_size' holds the last choice, the per-user copy can be stale.
        try {
            const size = Number(localStorage.getItem('app_font_size'));
            if (size && _data && _data.appearance) _data.appearance.fontSize = size;
        } catch (_) {}
        installNotificationProxy();
        installCallAudioProxy();
        installSettingsServiceBridge();
        setupBroadcast();

        // Hand off from the pre-boot buffer to the permanent listener now that
        // _activeUserId and _data are resolved. Anything queued while this frame
        // was still loading gets applied for real instead of being lost.
        try { if (_preBootChannel) _preBootChannel.close(); } catch (_) {}
        if (_preBootQueue.length) {
            _preBootQueue.forEach(function (message) {
                if (message.userId !== _activeUserId) return;
                if (message.type === 'set' && message.path) {
                    AppSettings.set(message.path, message.value, { silent: false, skipBroadcast: true, source: 'broadcast' });
                }
                if (message.type === 'merge' && message.settings) {
                    AppSettings.merge(message.settings, { silent: false, skipBroadcast: true, source: 'broadcast' });
                }
            });
            _preBootQueue = [];
        }

        applyToDOM(_data);
        persist();
        setupAuthListeners();

        _readyResolve();
        try {
            global.dispatchEvent(new CustomEvent('appSettingsReady', {
                detail: {
                    settings: clone(_data),
                    userId: _activeUserId
                }
            }));
        } catch (_) {}

        debugLog('[AppSettings] Ready with local cache for user:', _activeUserId);

        if (auth.token && auth.userId && auth.userId !== 'guest') {
            AppSettings.refreshFromServer({ force: false, reason: 'boot' }).catch(() => {});
        }
    }

    const AppSettings = {
        get ready() {
            return _ready;
        },

        get DEFAULTS() {
            return DEFAULTS;
        },

        get currentUserId() {
            return _activeUserId;
        },

        get(path) {
            if (!path) return clone(_data);
            return clone(getByPath(_data, path));
        },

        getAll() {
            return clone(_data);
        },

        set(path, value, options) {
            const opts = options || {};
            if (!path) return;
            // privacy.lastSeen is an audience string ('everyone' | 'friends' | 'nobody'); the Profile switch sends a boolean. A boolean false
            // is falsy, so normalizeIncomingSettings() replaced it with 'everyone' and the switch snapped back on.
            if (path === 'privacy.lastSeen' && typeof value === 'boolean') value = value ? 'everyone' : 'nobody';

            const current = getByPath(_data, path);
            if (!opts.force && isEqual(current, value)) return;

            setByPath(_data, path, clone(value));
            // ROOT-CAUSE FIX (A SETTING THAT WILL NOT TURN BACK ON / LOOKS APPLIED THEN REVERTS): normalizeIncomingSettings() treats the
            // legacy server fields (ringtone_enabled, notification_enabled, read_receipts, auto_download_media) as a veto -
            // `raw.ringtone_enabled !== false && notifications.notificationSound !== false`. Once the server snapshot had stored one of
            // them as false, enabling the modern key from Settings was overwritten back to false on the very next normalise, so the
            // switch flipped on screen but never took effect. An explicit user change must also update its legacy twin.
            if (typeof value === 'boolean' && LEGACY_TWINS[path]) _data[LEGACY_TWINS[path]] = value;
            _data = normalizeIncomingSettings(_data);
            persist();
            applyToDOM(_data);
            syncLegacyStores();

            if (!opts.silent) {
                notifySubscribers(path, value, { source: opts.source || 'local-set' });
            }

            if (!opts.skipBroadcast) {
                broadcastMessage({ type: 'set', path, value });
            }

            debugLog('[AppSettings] Applied setting:', path, value);
        },

        merge(partial, options) {
            const opts = options || {};
            if (!partial || typeof partial !== 'object') return;

            const nextData = normalizeIncomingSettings(mergeDeep(_data, partial));
            if (!opts.force && isEqual(_data, nextData)) return;

            _data = nextData;
            persist();
            applyToDOM(_data);
            syncLegacyStores();

            if (!opts.silent) {
                notifySubscribers('*', clone(_data), { source: opts.source || 'merge' });
            }

            if (!opts.skipBroadcast) {
                broadcastMessage({ type: 'merge', settings: clone(partial) });
            }

            debugLog('[AppSettings] Merged settings payload');
        },

        reset() {
            _data = clone(DEFAULTS);
            persist();
            applyToDOM(_data);
            syncLegacyStores();
            notifySubscribers('*', clone(_data), { source: 'reset' });
            broadcastMessage({ type: 'merge', settings: clone(_data) });
        },

        subscribe(callback, filter) {
            if (typeof callback !== 'function') return function noop() {};
            const subscription = {
                id: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
                callback,
                filter: filter || null
            };
            _subscribers.push(subscription);
            try {
                callback(clone(_data), null, null, { source: 'initial' });
            } catch (_) {}
            return function unsubscribe() {
                _subscribers = _subscribers.filter((entry) => entry.id !== subscription.id);
            };
        },

        loadLocal(userId) {
            setActiveUser(userId || readAuthSnapshot().userId || 'guest');
            return clone(_data);
        },

        async refreshFromServer(options) {
            const opts = options || {};
            // Login fires several events at once (session:ready, user-login, user-logged-in,
            // token:stored, storage-sync). "force" used to start a NEW GET /settings for each,
            // i.e. 4-6 identical DB-backed requests per login. Share the in-flight request, and
            // reuse a result fetched within the last 5s for the same user.
            if (_serverSyncPromise) return _serverSyncPromise;
            if (opts.force && _lastServerSyncUser === _activeUserId && Date.now() - _lastServerSyncAt < 5000) {
                return Promise.resolve(clone(_data));
            }

            _serverSyncPromise = fetchServerSettings()
                .then((serverSettings) => {
                    if (!serverSettings || typeof serverSettings !== 'object') return null;
                    _lastServerSyncAt = Date.now();
                    _lastServerSyncUser = _activeUserId;
                    debugLog('[AppSettings] Loaded settings from backend');
                    AppSettings.merge(serverSettings, {
                        silent: false,
                        skipBroadcast: true,
                        source: opts.reason || 'server-sync'
                    });
                    return clone(_data);
                })
                .catch((error) => {
                    const message = error?.message || 'Unknown error';
                    // Only log in debug mode — these are expected while the backend
                    // is starting up or when the user is not yet authenticated.
                    // Using debugWarn (not console.warn) prevents console noise on every page load.
                    debugWarn('[AppSettings] Backend settings load failed:', message);
                    return null;
                })
                .finally(() => {
                    _serverSyncPromise = null;
                });

            return _serverSyncPromise;
        },

        syncOnLogin(detail) {
            const payload = detail || {};
            const incomingUserId = payload?.user?.id || payload?.userId || readAuthSnapshot().userId;
            if (incomingUserId) {
                setActiveUser(incomingUserId);
            }
            if (payload.settings && typeof payload.settings === 'object') {
                AppSettings.merge(payload.settings, {
                    silent: false,
                    source: 'login-payload'
                });
            }
            return AppSettings.refreshFromServer({ force: true, reason: 'sync-on-login' });
        },

        diagnostics() {
            return {
                version: VERSION,
                userId: _activeUserId,
                subscriberCount: _subscribers.length,
                hasBroadcastChannel: !!_broadcast,
                data: clone(_data)
            };
        }
    };

    global.AppSettings = AppSettings;

    global.addEventListener('settingsUpdated', function (event) {
        const settings = event?.detail?.settings || event?.detail || null;
        if (settings && typeof settings === 'object') {
            AppSettings.merge(settings, { source: 'legacy-settingsUpdated' });
        }
    });

    global.addEventListener('settings_updated', function (event) {
        const settings = event?.detail?.settings || event?.detail || null;
        if (settings && typeof settings === 'object') {
            AppSettings.merge(settings, {
                skipBroadcast: true,
                source: 'socket-settings_updated'
            });
        }
    });

    global.addEventListener('SETTINGS_GLOBAL_UPDATE', function (event) {
        const detail = event?.detail || {};
        if (detail.section && detail.key !== undefined) {
            AppSettings.set(`${detail.section}.${detail.key}`, detail.value, { source: 'legacy-global-update' });
        }
    });

    // Hydrate the cached settings immediately. AppSettings only needs the
    // documentElement for its synchronous visual application, so waiting for
    // DOMContentLoaded unnecessarily held every settings-dependent module behind
    // the full page parse on a warm resume.
    try {
        boot();
    } catch (error) {
        console.warn('[AppSettings] Immediate boot failed; retrying after DOM ready:', error.message);
        document.addEventListener('DOMContentLoaded', boot, { once: true });
    }

    debugLog('[AppSettings] Module registered');

    // FIX-009: KynSettings — uniform API for all modules/iframes to read settings
    // Usage: const s = window.KynSettings.load(); window.KynSettings.onChange(cb);
    global.KynSettings = {
        load: function() {
            try { return JSON.parse(localStorage.getItem('kyn_app_settings') || '{}'); } catch(_) { return {}; }
        },
        onChange: function(cb) {
            if (typeof cb !== 'function') return function(){};
            function onCustom(e) { cb(e.detail || global.KynSettings.load()); }
            function onStorage(e) {
                if (e.key === 'kyn_app_settings') {
                    try { cb(JSON.parse(e.newValue || '{}')); } catch(_) { cb(global.KynSettings.load()); }
                }
            }
            global.addEventListener('kyn:settings:changed', onCustom);
            global.addEventListener('storage', onStorage);
            return function() {
                global.removeEventListener('kyn:settings:changed', onCustom);
                global.removeEventListener('storage', onStorage);
            };
        },
        apply: function(partial) {
            if (global.AppSettings && typeof global.AppSettings.merge === 'function') {
                global.AppSettings.merge(partial);
            }
        }
    };

})(typeof window !== 'undefined' ? window : globalThis);