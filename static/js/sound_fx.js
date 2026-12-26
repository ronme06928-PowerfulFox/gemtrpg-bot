/* static/js/sound_fx.js */

(function () {
    if (typeof window === 'undefined') return;
    if (window.SoundFx) return;

    const STORAGE_KEYS = {
        enabled: 'sound_fx_enabled',
        volume: 'sound_fx_volume',
        diceSources: 'sound_fx_dice_sources'
    };

    const DEFAULT_DICE_SOURCES = [
        '/static/audio/dice-roll.mp3'
    ];
    // 名前と素材の対応。何種類かある素材は、順に鳴らし分ける。試聴ページは、この表を書き換えて音の案を鳴らす。
    const EFFECT_SOURCES = {
        roll: ['/static/audio/dice-roll.mp3'],
        reroll: ['/static/audio/dice-reroll.mp3'],
        clash: ['/static/audio/clash.mp3', '/static/audio/clash-2.mp3', '/static/audio/clash-3.mp3'],
        flash: ['/static/audio/flash.mp3'],
        guard: ['/static/audio/guard.mp3'],
        chip: ['/static/audio/chip.mp3'],
        shatter: ['/static/audio/shatter.mp3'],
        evade: ['/static/audio/evade.mp3'],
        soak: ['/static/audio/soak.mp3'],
        round: ['/static/audio/round.mp3'],
        enter: ['/static/audio/enter.mp3'],
        ready: ['/static/audio/ready.mp3'],
        victory: ['/static/audio/victory.mp3'],
        defeat: ['/static/audio/defeat.mp3'],
        pick: ['/static/audio/pick.mp3'],
        aim: ['/static/audio/aim.mp3'],
        commit: ['/static/audio/commit.mp3'],
        cancel: ['/static/audio/cancel.mp3'],
        deny: ['/static/audio/deny.mp3'],
        aid: ['/static/audio/aid.mp3'],
        wide: ['/static/audio/wide.mp3'],
        appear: ['/static/audio/appear.mp3'],
        vanish: ['/static/audio/vanish.mp3'],
        rise: ['/static/audio/rise.mp3'],
        cut: ['/static/audio/cut.mp3'],
        sweep: ['/static/audio/sweep.mp3'],
        swing: ['/static/audio/swing.mp3'],
        blow: ['/static/audio/blow.mp3'],
        rush: ['/static/audio/rush.mp3'],
        thrust: ['/static/audio/thrust.mp3'],
        cutStrong: ['/static/audio/cutStrong.mp3'],
        blowStrong: ['/static/audio/blowStrong.mp3'],
        thrustStrong: ['/static/audio/thrustStrong.mp3'],
        circle: ['/static/audio/circle.mp3'],
        bladeFly: ['/static/audio/bladeFly.mp3'],
        bladeBolt: ['/static/audio/bladeBolt.mp3'],
        hammerFly: ['/static/audio/hammerFly.mp3'],
        hammerBolt: ['/static/audio/hammerBolt.mp3'],
        needleFly: ['/static/audio/needleFly.mp3'],
        needleBolt: ['/static/audio/needleBolt.mp3'],
        slashFly: ['/static/audio/slashFly.mp3'],
        slashBolt: ['/static/audio/slashBolt.mp3'],
        strikeFly: ['/static/audio/strikeFly.mp3'],
        strikeBolt: ['/static/audio/strikeBolt.mp3'],
        pierceFly: ['/static/audio/pierceFly.mp3'],
        pierceBolt: ['/static/audio/pierceBolt.mp3'],
        charge: ['/static/audio/charge.mp3'],
        heavy: ['/static/audio/heavy.mp3'],
        fall: ['/static/audio/fall.mp3'],
        run: ['/static/audio/run.mp3'],
        speed: ['/static/audio/speed.mp3', '/static/audio/speed-2.mp3'],
        resolve: ['/static/audio/resolve.mp3'],
        'gem-blessing': ['/static/audio/gem-blessing.mp3']
    };
    const LEGACY_DEFAULT_DICE_SOURCES = new Set([
        '/audio/dice-roll.mp3',
        '/audio/dice-roll.ogg',
        '/audio/dice-roll.wav',
        '/static/audio/dice-roll.mp3',
        '/static/audio/dice-roll.ogg',
        '/static/audio/dice-roll.wav',
        'audio/dice-roll.mp3',
        'audio/dice-roll.ogg',
        'audio/dice-roll.wav',
        'static/audio/dice-roll.mp3',
        'static/audio/dice-roll.ogg',
        'static/audio/dice-roll.wav'
    ]);

    const MIN_INTERVAL_MS = 90;
    const MAX_TRACKED_LOG_KEYS = 2500;
    const PRUNE_TARGET = 1800;
    const POOL_SIZE_PER_SOURCE = 2; // 同じ素材を重ねる数
    const MAX_VOICES = 8; // 全部で重ねる数
    const PEAK = 0.7; // 重なった山を丸め始める高さ。1音では届かない
    const HEADROOM = 4; // 丸めが受け止める高さ

    const playedLogKeys = new Set();
    let lastSignature = '';
    let lastSignatureAt = 0;
    let lastPlayAt = 0;
    let preferredSourceIndex = 0;
    let warnedNoSource = false;
    let sourceUnavailable = false;
    let unlocked = false;
    let unlockListenerAttached = false;
    let audioContext = null;
    let mixer = null;
    let lastFailure = null;
    const sourceAudioPool = new Map();
    const effectBuffers = new Map();
    const namedVoices = new Set();

    let enabled = loadBool(STORAGE_KEYS.enabled, true);
    let volume = clamp(loadNumber(STORAGE_KEYS.volume, 0.55), 0, 1);
    let diceSources = normalizeSourceList(loadArray(STORAGE_KEYS.diceSources, DEFAULT_DICE_SOURCES));
    persist(STORAGE_KEYS.diceSources, JSON.stringify(diceSources));

    function loadBool(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null) return fallback;
            return raw === '1' || raw === 'true';
        } catch (_e) {
            return fallback;
        }
    }

    function loadNumber(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null) return fallback;
            const n = Number(raw);
            return Number.isFinite(n) ? n : fallback;
        } catch (_e) {
            return fallback;
        }
    }

    function loadArray(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback.slice();
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return fallback.slice();
            return parsed;
        } catch (_e) {
            return fallback.slice();
        }
    }

    function persist(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (_e) {
            // ignore localStorage errors
        }
    }

    function clamp(n, min, max) {
        return Math.max(min, Math.min(max, n));
    }

    function normalizeSourceList(value) {
        const raw = Array.isArray(value) ? value : [value];
        const seen = new Set();
        const out = [];
        raw.forEach((v) => {
            const s = String(v || '').trim();
            if (!s || seen.has(s)) return;
            seen.add(s);
            out.push(s);
        });
        if (out.length <= 0) return DEFAULT_DICE_SOURCES.slice();
        const isLegacyOnly = out.every((src) => LEGACY_DEFAULT_DICE_SOURCES.has(src));
        if (isLegacyOnly) return DEFAULT_DICE_SOURCES.slice();
        return out;
    }

    function attachUnlockListeners() {
        if (unlockListenerAttached) return;
        unlockListenerAttached = true;
        const opts = { capture: true, passive: true, once: true };
        window.addEventListener('pointerdown', unlock, opts);
        window.addEventListener('keydown', unlock, opts);
        window.addEventListener('touchstart', unlock, opts);
    }

    function prunePlayedLogKeys() {
        if (playedLogKeys.size <= MAX_TRACKED_LOG_KEYS) return;
        const keep = Array.from(playedLogKeys).slice(-PRUNE_TARGET);
        playedLogKeys.clear();
        keep.forEach((k) => playedLogKeys.add(k));
    }

    function buildLogKey(logData) {
        const hasId = (logData && logData.log_id !== undefined && logData.log_id !== null);
        if (hasId) {
            const id = String(logData.log_id);
            const hasTs = (logData.timestamp !== undefined && logData.timestamp !== null);
            return hasTs ? `${id}:${String(logData.timestamp)}` : id;
        }
        return '';
    }

    function alreadyPlayed(logData) {
        const key = buildLogKey(logData);
        if (key) {
            if (playedLogKeys.has(key)) return true;
            playedLogKeys.add(key);
            prunePlayedLogKeys();
            return false;
        }

        const sig = `${String(logData?.type || '')}|${String(logData?.user || '')}|${String(logData?.message || '')}`;
        const now = Date.now();
        const duplicated = (sig === lastSignature && (now - lastSignatureAt) < 400);
        lastSignature = sig;
        lastSignatureAt = now;
        return duplicated;
    }

    function isDiceLikeChat(message) {
        const text = String(message || '');
        if (!/\d+d\d+/i.test(text)) return false;
        return /(?:=|->)/.test(text);
    }

    function isDiceLog(logData) {
        const type = String(logData?.type || '').toLowerCase();
        if (type === 'dice' || type === 'dice_roll') return true;
        if (type === 'chat' && isDiceLikeChat(logData?.message)) return true;
        return false;
    }

    function parseError(err) {
        return {
            name: String(err?.name || ''),
            message: String(err?.message || '')
        };
    }

    function resetSourceHealth() {
        sourceUnavailable = false;
        warnedNoSource = false;
    }

    function sourceList() {
        const raw = normalizeSourceList(diceSources);
        if (raw.length <= 0) return DEFAULT_DICE_SOURCES.slice();
        return raw;
    }

    function createPooledAudio(src) {
        const audio = new Audio(src);
        audio.preload = 'auto';
        audio.volume = volume;
        audio.playsInline = true;
        try {
            audio.load();
        } catch (_e) {
            // Ignore warmup/load errors.
        }
        return audio;
    }

    function ensureSourcePool(src) {
        const key = String(src || '').trim();
        if (!key) return [];
        let pool = sourceAudioPool.get(key);
        if (!Array.isArray(pool)) {
            pool = [];
            sourceAudioPool.set(key, pool);
        }
        if (pool.length <= 0) {
            for (let i = 0; i < POOL_SIZE_PER_SOURCE; i += 1) {
                pool.push(createPooledAudio(key));
            }
        }
        return pool;
    }

    function updateAllPoolVolumes() {
        sourceAudioPool.forEach((pool) => {
            if (!Array.isArray(pool)) return;
            pool.forEach((audio) => {
                if (!audio) return;
                audio.volume = volume;
            });
        });
    }

    function warmupSources() {
        const sources = sourceList();
        sources.forEach((src) => {
            const pool = ensureSourcePool(src);
            pool.forEach((audio) => {
                if (!audio) return;
                try {
                    audio.load();
                } catch (_e) {
                    // Ignore warmup/load errors.
                }
            });
        });
    }

    function availableAudio(pool) {
        return pool.find(audio => audio.paused || audio.ended);
    }

    function restartHtmlAudio(audio, playbackVolume) {
        audio.volume = playbackVolume;
        try {
            if (!audio.paused) audio.pause();
            audio.currentTime = 0;
        } catch (_e) {
            // Ignore seek/reset errors.
        }
        return audio.play();
    }

    async function playHtmlAudio(src) {
        const pool = ensureSourcePool(src);
        let audio = availableAudio(pool);
        if (!audio) {
            audio = createPooledAudio(src);
            pool.push(audio);
        }
        await restartHtmlAudio(audio, volume);
        return true;
    }

    function canPlayEffect() {
        return enabled && unlocked && !document.hidden;
    }

    async function prepareNamedBuffer(src) {
        if (!audioContext?.decodeAudioData || effectBuffers.has(src)) return;
        effectBuffers.set(src, null);
        try {
            const response = await fetch(src);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            effectBuffers.set(src, await audioContext.decodeAudioData(await response.arrayBuffer()));
        } catch (_error) {
            effectBuffers.delete(src);
        }
    }

    // 全ての音をまとめ、重なった山だけを丸めてから、音量を掛ける。
    function openMixer() {
        const entry = audioContext.createGain();
        const limit = audioContext.createWaveShaper();
        const master = audioContext.createGain();
        entry.gain.value = 1 / HEADROOM;
        limit.curve = Float32Array.from({ length: 4097 }, (_, i) => {
            const x = (i / 2048 - 1) * HEADROOM;
            const over = Math.abs(x) - PEAK;
            return over <= 0 ? x : Math.sign(x) * (PEAK + (1 - PEAK) * Math.tanh(over / (1 - PEAK)));
        });
        master.gain.value = volume;
        entry.connect(limit);
        limit.connect(master);
        master.connect(audioContext.destination);
        return { entry, master };
    }

    // 鳴らす余地を作る。いっぱいなら、いちばん小さい音が譲る。
    function makeRoom(src, when, end, level) {
        const together = [...namedVoices].filter(v => v.when < end && v.end > when);
        if (together.filter(v => v.src === src).length >= POOL_SIZE_PER_SOURCE) return false;
        if (together.length < MAX_VOICES) return true;
        const quietest = together.reduce((a, b) => (b.level < a.level ? b : a));
        if (quietest.level >= level) return false;
        quietest.cancel();
        return true;
    }

    function scheduleNamedBuffer(src, buffer, at, { gain: level, pan }) {
        const stamp = audioContext.getOutputTimestamp?.();
        const now = audioContext.currentTime;
        const when = Math.max(now, stamp?.performanceTime > 0
            ? stamp.contextTime + (at - stamp.performanceTime) / 1000
            : now + (at - performance.now()) / 1000);
        const end = when + buffer.duration;
        if (!makeRoom(src, when, end, level)) return null;

        mixer ??= openMixer();
        const source = audioContext.createBufferSource();
        const gain = audioContext.createGain();
        const place = audioContext.createStereoPanner();
        source.buffer = buffer;
        gain.gain.value = level;
        place.pan.value = pan;
        const release = () => {
            if (!namedVoices.delete(voice)) return;
            source.disconnect();
            gain.disconnect();
            place.disconnect();
        };
        const voice = { src, when, end, level, cancel() {
            if (!namedVoices.has(voice)) return;
            source.stop();
            release();
        } };
        namedVoices.add(voice);
        source.onended = release;
        try {
            source.connect(gain);
            gain.connect(place);
            place.connect(mixer.entry);
            source.start(when);
        } catch (error) {
            release();
            throw error;
        }
        return voice.cancel;
    }

    function scheduleNamedHtml(src, at, gain) {
        const pool = ensureSourcePool(src);
        let audio;
        const release = () => {
            if (!namedVoices.delete(voice)) return;
            clearTimeout(timer);
            audio?.removeEventListener('ended', release);
        };
        const voice = { cancel() {
            if (!namedVoices.has(voice)) return;
            release();
            audio?.pause();
        } };
        const timer = setTimeout(async () => {
            if (!canPlayEffect()) return release();
            try {
                audio = availableAudio(pool);
                if (!audio) return release();
                audio.addEventListener('ended', release, { once: true });
                await restartHtmlAudio(audio, Math.min(1, volume * gain));
            } catch (_error) {
                release();
            }
        }, Math.max(0, at - performance.now()));
        namedVoices.add(voice);
        return voice.cancel;
    }

    /** gain は音量設定への倍率、pan は左右（−1〜1）、take は何種類かある素材の番号。素材のない名前は鳴らさない。 */
    function playNamed(name, at, { gain = 1, pan = 0, take = 0 } = {}) {
        if (!canPlayEffect() || !Object.prototype.hasOwnProperty.call(EFFECT_SOURCES, name)) return null;
        const src = EFFECT_SOURCES[name][take % EFFECT_SOURCES[name].length];
        const buffer = effectBuffers.get(src);
        if (buffer && audioContext.state === 'running') {
            try {
                return scheduleNamedBuffer(src, buffer, at, { gain, pan });
            } catch (_error) {
                // A browser can reject Web Audio even after decoding.
            }
        }
        return scheduleNamedHtml(src, at, gain);
    }

    function stopNamedSounds() {
        namedVoices.forEach(voice => voice.cancel());
    }

    async function playFromSources() {
        const sources = sourceList();
        const total = sources.length;
        if (total === 0) return { ok: false, blocked: false, failures: [] };

        const failures = [];
        let blocked = false;

        for (let step = 0; step < total; step += 1) {
            const idx = (preferredSourceIndex + step) % total;
            const src = String(sources[idx] || '').trim();
            if (!src) continue;

            try {
                await playHtmlAudio(src);
                preferredSourceIndex = idx;
                return { ok: true, blocked: false, source: src, failures };
            } catch (err) {
                const parsed = parseError(err);
                if (parsed.name === 'NotAllowedError') blocked = true;
                failures.push({ src, ...parsed });
            }
        }

        return { ok: false, blocked, failures };
    }

    async function ensureAudioContextReady(force) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return false;
        if (!audioContext) {
            try {
                audioContext = new Ctx();
            } catch (_e) {
                return false;
            }
        }
        if (audioContext.state === 'running') return true;
        if (!force && !unlocked) return false;
        try {
            await audioContext.resume();
            return audioContext.state === 'running';
        } catch (_e) {
            return false;
        }
    }

    async function playFallbackTone(options = {}) {
        const opts = options || {};
        const ready = await ensureAudioContextReady(Boolean(opts.force));
        if (!ready || !audioContext) return false;

        const now = audioContext.currentTime;
        const gain = audioContext.createGain();
        const oscA = audioContext.createOscillator();
        const oscB = audioContext.createOscillator();

        oscA.type = 'triangle';
        oscB.type = 'square';
        oscA.frequency.setValueAtTime(680, now);
        oscB.frequency.setValueAtTime(1120, now);

        const g = Math.max(0.02, Math.min(0.22, volume * 0.32));
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(g, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

        oscA.connect(gain);
        oscB.connect(gain);
        gain.connect(audioContext.destination);

        oscA.start(now);
        oscB.start(now);
        oscA.stop(now + 0.14);
        oscB.stop(now + 0.12);

        return true;
    }

    async function playDiceRoll(options = {}) {
        const opts = options || {};
        const force = Boolean(opts.force);

        if ((!enabled && !force) || volume <= 0) return false;
        if (!unlocked && !force) return false;

        const now = Date.now();
        const bypassThrottle = Boolean(opts.bypassThrottle || force);
        if (!bypassThrottle && (now - lastPlayAt) < MIN_INTERVAL_MS) return false;
        lastPlayAt = now;

        const result = await playFromSources();
        if (result.ok) {
            resetSourceHealth();
            lastFailure = null;
            return true;
        }

        lastFailure = {
            at: now,
            blocked: Boolean(result.blocked),
            failures: Array.isArray(result.failures) ? result.failures.slice(0, 8) : []
        };

        if (!result.blocked) {
            sourceUnavailable = true;
            if (!warnedNoSource) {
                warnedNoSource = true;
                console.warn('[SoundFx] Dice SE source failed. Check /audio/dice-roll.* or configure SoundFx.setDiceSource(path).');
            }
        }

        const allowFallback = (opts.allowFallback !== false);
        if (allowFallback) {
            const fallbackOk = await playFallbackTone({ force });
            if (fallbackOk) return true;
        }

        return false;
    }

    function maybePlayForLog(logData) {
        if (!logData || typeof logData !== 'object') return false;
        if (!isDiceLog(logData)) return false;
        if (alreadyPlayed(logData)) return false;
        void playDiceRoll();
        return true;
    }

    function setEnabled(value) {
        enabled = Boolean(value);
        if (!enabled) stopNamedSounds();
        persist(STORAGE_KEYS.enabled, enabled ? '1' : '0');
        return enabled;
    }

    function setVolume(value) {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
            volume = clamp(parsed, 0, 1);
            persist(STORAGE_KEYS.volume, String(volume));
            updateAllPoolVolumes();
            if (mixer) mixer.master.gain.value = volume;
        }
        return volume;
    }

    function setDiceSources(value) {
        const cleaned = normalizeSourceList(value);
        diceSources = cleaned;
        preferredSourceIndex = 0;
        resetSourceHealth();
        sourceAudioPool.clear();
        warmupSources();
        persist(STORAGE_KEYS.diceSources, JSON.stringify(diceSources));
        return diceSources.slice();
    }

    function getSettings() {
        return {
            enabled,
            volume,
            diceSources: sourceList(),
            unlocked,
            sourceUnavailable,
            lastFailure: lastFailure ? { ...lastFailure } : null
        };
    }

    function configure(options = {}) {
        if (options.enabled !== undefined) setEnabled(options.enabled);
        if (options.volume !== undefined) setVolume(options.volume);
        if (options.diceSrc !== undefined) setDiceSources([options.diceSrc]);
        if (options.diceSources !== undefined) setDiceSources(options.diceSources);
        return getSettings();
    }

    function unlock() {
        unlocked = true;
        warmupSources();
        void ensureAudioContextReady(true);
        Object.values(EFFECT_SOURCES).flat().forEach(src => void prepareNamedBuffer(src));
        return unlocked;
    }

    function resetFailures() {
        lastFailure = null;
        resetSourceHealth();
        return true;
    }

    attachUnlockListeners();
    warmupSources();
    document.addEventListener?.('visibilitychange', () => {
        if (document.hidden) stopNamedSounds();
    });

    window.SoundFx = {
        effectSources: EFFECT_SOURCES,
        canPlayEffect,
        playNamed,
        stopNamed: stopNamedSounds,
        configure,
        getSettings,
        setEnabled,
        setVolume,
        setDiceSources,
        setDiceSource: (src) => setDiceSources([src]),
        unlock,
        resetFailures,
        playDiceRoll,
        isDiceLog,
        maybePlayForLog
    };
})();
