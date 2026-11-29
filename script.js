// Workout content — populated from exercises.json before WorkoutTimer is constructed
let EXERCISES = [];
let SETS = [];

const VOICE_STORAGE_KEY = 'devstretch.voice';
const VOICE_PRESETS = {
    default: { rate: 0.95, pitch: 1.0 },
    robotic: { rate: 0.7,  pitch: 0.5 },
    cartoon: { rate: 1.15, pitch: 1.6 },
    deep:    { rate: 0.9,  pitch: 0.6 },
    bright:  { rate: 1.0,  pitch: 1.35 }
};
const DEFAULT_VOICE_NAMES = ['Samantha', 'Zira', 'Karen', 'Google US English'];

class WorkoutTimer {
    constructor() {
        this.currentSetIndex = 0;
        this.activeSetIndex = 0;
        this.notifications = new NotificationManager();

        this.reminder = new ReminderTimer();
        this.reminder.onTick = (secs, state) => { if (!this.isRunning) this.updateDisplay(); };
        this.reminder.onComplete = () => this._onReminderComplete();

        this._resolveSetExercises(); // sets this.exercises from SETS[0]
        this.wakeLock = null;
        this.currentExerciseIndex = 0;
        this.currentTime = 0;
        this.isRunning = false;
        this.isResting = false;
        this.restTime = 5;
        this.totalElapsedTime = 0;
        this.timer = null;
        this.soundEnabled = true;
        this.voiceEnabled = true;
        this.autoStart = false; // when true, sets and the reminder chain hands-free

        this.selectedVoice = null;
        this.selectedVoiceURI = null;
        this.presetId = 'default';
        this._englishVoices = [];
        this._loadVoicePrefs();
        if (window.speechSynthesis) {
            // Voices often arrive asynchronously; refresh on both immediate + change.
            this._refreshVoices();
            window.speechSynthesis.addEventListener('voiceschanged', () => this._refreshVoices());
        }

        this.halfwayAnnounced = false;
        this.lastTenAnnounced = false;
        this.nextExAnnounced = false;
        this._nagTimer = null;
        this._speakTimer = null;    // defers speak() after cancel() (Chrome clips same-turn speak)
        this._speakDone = null;     // resolve waiter when utterance ends / is superseded
        this._awaitingAnnounce = false; // freeze countdown until exercise announce finishes
        this._announceToken = 0;    // invalidates superseded announce→timer callbacks
        this._lastTickTs = 0;       // wall-clock anchor so the timer survives background-tab throttling
        this._suppressCues = false; // mute sound/voice while fast-forwarding missed seconds

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState !== 'visible') return;
            if (this.isRunning) {
                this.tick(); // catch up immediately instead of waiting for the next interval
                this.requestWakeLock(); // browsers release the lock when the tab is hidden
            } else if (this.reminder.state === 'running') {
                this.reminder.sync();
            }
        });

        this.rebootBtn = document.getElementById('rebootBtn');
        if (this.rebootBtn) {
            this.rebootBtn.addEventListener('click', () => this.reset());
        }

        this.sounds = {
            beep: new Audio('sounds/beep-01a.wav'),
            start: new Audio('sounds/beep-07a.wav'),
            complete: new Audio('sounds/complete.wav'),
            pause: new Audio('sounds/pause.wav'),
            reset: new Audio('sounds/Alarm03.wav'),
            bell: new Audio('sounds/long-bell.wav')
        };

        this.initElements();
        this.updateSetDisplay(); // set label reads SETS.length, must run after initElements
        this.bindEvents();
        this.updateDisplay();
        this.updateNavButtons();
        this.runBootSequence();
    }

    initElements() {
        this.timerText = document.getElementById('timerText');
        this.timerLabel = document.getElementById('timerLabel');
        this.timerDisplay = document.getElementById('timerDisplay');
        this.progressText = document.getElementById('progressText');
        this.sectionBadge = document.getElementById('sectionBadge');
        this.exerciseName = document.getElementById('exerciseName');
        this.exerciseSubtitle = document.getElementById('exerciseSubtitle');
        this.exerciseDescription = document.getElementById('exerciseDescription');
        this.exerciseEmoji = document.getElementById('exerciseEmoji');
        this.statCurrent = document.getElementById('statCurrent');
        this.statTotal = document.getElementById('statTotal');
        this.statTotalTime = document.getElementById('statTotalTime');
        this.statElapsed = document.getElementById('statElapsed');
        this.startBtn = document.getElementById('startBtn');
        this.pauseBtn = document.getElementById('pauseBtn');
        this.resetBtn = document.getElementById('resetBtn');
        this.prevBtn = document.getElementById('prevBtn');
        this.nextBtn = document.getElementById('nextBtn');
        this.soundToggle = document.getElementById('soundToggle');
        this.voiceToggle = document.getElementById('voiceToggle');
        this.autoStartToggle = document.getElementById('autoStartToggle');
        this.reminderSelect = document.getElementById('reminderSelect');
        this.remStartBtn = document.getElementById('remStartBtn');
        this.remPauseBtn = document.getElementById('remPauseBtn');
        this.remResetBtn = document.getElementById('remResetBtn');
        this.voiceSelect = document.getElementById('voiceSelect');
        this.presetSelect = document.getElementById('presetSelect');
        this.voicePreviewBtn = document.getElementById('voicePreviewBtn');
        this.controls = document.querySelector('.controls');
        this.exerciseInfo = document.getElementById('exerciseInfo');
        this.statusLine = document.getElementById('statusLine');
        this.setPrevBtn  = document.getElementById('setPrevBtn');
        this.setNextBtn  = document.getElementById('setNextBtn');
        this.skipSetBtn  = document.getElementById('skipSetBtn');
        this.setLabel    = document.getElementById('setLabel');
        this.setName     = document.getElementById('setName');

        if (this.presetSelect) this.presetSelect.value = this.presetId;
        this._populateVoiceSelect();

        const totalWorkoutTime = this.exercises.reduce((acc, ex) => acc + ex.duration, 0) + (this.exercises.length - 1) * this.restTime;
        this.statTotal.textContent = this.exercises.length;
        this.statTotalTime.textContent = `~${Math.ceil(totalWorkoutTime / 60)}m`;
    }

    bindEvents() {
        this.startBtn.addEventListener('click', () => this.start());
        this.pauseBtn.addEventListener('click', () => this.pause());
        this.resetBtn.addEventListener('click', () => this.reset());
        this.prevBtn.addEventListener('click', () => this.skipTo(this.currentExerciseIndex - 1));
        this.nextBtn.addEventListener('click', () => this.skipTo(this.currentExerciseIndex + 1));
        this.soundToggle.addEventListener('click', () => this.toggleSound());
        this.voiceToggle.addEventListener('click', () => this.toggleVoice());
        this.autoStartToggle.addEventListener('click', () => this.toggleAutoStart());
        this.remStartBtn.addEventListener('click', () => this._reminderStart());
        this.remPauseBtn.addEventListener('click', () => this._reminderPause());
        this.remResetBtn.addEventListener('click', () => this._reminderReset());
        this.setPrevBtn.addEventListener('click', () => this._prevSet());
        this.setNextBtn.addEventListener('click', () => this._nextSet());
        this.skipSetBtn.addEventListener('click', () => this.skipSet());
        if (this.voiceSelect) {
            this.voiceSelect.addEventListener('change', () => this._onVoiceSelectChange());
        }
        if (this.presetSelect) {
            this.presetSelect.addEventListener('change', () => this._onPresetSelectChange());
        }
        if (this.voicePreviewBtn) {
            this.voicePreviewBtn.addEventListener('click', () => this.previewVoice());
        }
    }

    runBootSequence() {
        const bootEl = document.getElementById('bootSequence');
        const mainEl = document.getElementById('mainContent');
        const lines = bootEl.querySelectorAll('.boot-line');

        lines.forEach((line, i) => {
            setTimeout(() => {
                line.classList.add('visible');
                if (i === lines.length - 1) {
                    setTimeout(() => {
                        bootEl.style.opacity = '0';
                        bootEl.style.transition = 'opacity 0.5s';
                        setTimeout(() => {
                            bootEl.style.display = 'none';
                            mainEl.style.display = 'block';
                            mainEl.classList.add('fade-in');
                        }, 500);
                    }, 600);
                }
            }, i * 320);
        });
    }

    setStatus(msg) {
        if (this.statusLine) {
            this.statusLine.textContent = `> ${msg}`;
        }
    }

    async requestWakeLock() {
        try {
            if (!('wakeLock' in navigator)) return;
            // Drop any prior lock before requesting a new one (avoids leaks across resume)
            if (this.wakeLock) {
                try { await this.wakeLock.release(); } catch (_) {}
                this.wakeLock = null;
            }
            this.wakeLock = await navigator.wakeLock.request('screen');
            this.wakeLock.addEventListener('release', () => {
                console.log('Wake Lock was released');
            });
            // Intentionally do not setStatus — workout status must stay visible
        } catch (err) {
            console.warn(`DevStretch Plus: Wake Lock error: ${err.name}`);
        }
    }

    async releaseWakeLock() {
        if (!this.wakeLock) return;
        try {
            await this.wakeLock.release();
        } catch (_) {
            // already released by the browser
        }
        this.wakeLock = null;
    }

    start() {
        if (this.isRunning) return;
        this._clearNagTimer();
        // Set timer and reminder are mutually exclusive — drop any running/paused/
        // partial productivity countdown so it cannot resume after the set ends.
        this.reminder.reset();

        // Snapshot which set this session belongs to and resolve its exercises
        this.activeSetIndex = this.currentSetIndex;
        this._resolveSetExercises();

        this.isRunning = true;
        this.startBtn.style.display = 'none';
        this.pauseBtn.style.display = 'flex';
        this.updateNavButtons();
        this._updateSetNavButtons(); // after isRunning=true so SKIP SET enables
        this._updateReminderButtons(); // lock reminder controls for the set session
        this.requestWakeLock();

        let announceText;
        if (this.currentExerciseIndex === 0 && this.currentTime === 0 && !this.isResting) {
            this.currentTime = this.exercises[0].duration;
            const ex = this.exercises[0];
            const setName = SETS[this.activeSetIndex].name;
            announceText = `Starting ${setName}. ${this._exerciseAnnounceText(ex, 0)}`;
            this.setStatus(`Running Set ${SETS[this.activeSetIndex].number}: ${ex.name}`);
        } else {
            const ex = this.exercises[this.currentExerciseIndex];
            announceText = `Resuming. ${this._exerciseAnnounceText(ex, this.currentExerciseIndex)} ${this.currentTime} seconds remaining.`;
            this.setStatus(`Resumed: ${ex.name}`);
        }

        this.updateDisplay();
        this.playSound('start');
        // Countdown starts only after the full exercise announce finishes.
        this._startExerciseTimerAfterAnnounce(announceText);
    }

    pause() {
        if (!this.isRunning) return;
        this.isRunning = false;
        this._awaitingAnnounce = false;
        this._announceToken++; // drop any in-flight announce→timer callback
        this.startBtn.style.display = 'flex';
        this.pauseBtn.style.display = 'none';
        this.startBtn.innerHTML = '<span class="btn-icon">▶</span><span>RESUME</span>';
        clearInterval(this.timer);
        this.timer = null;
        this.releaseWakeLock();
        this.playSound('pause');
        this.speak('Paused.');
        this.setStatus('PAUSED - click RESUME to continue');
        this.updateNavButtons();
        this._updateSetNavButtons();
        // Mid-set pause still locks reminder — end/skip/reset required to start one.
        this._updateReminderButtons();
    }

    reset() {
        this._clearNagTimer();
        this.reminder.reset();
        this.isRunning = false;
        this._awaitingAnnounce = false;
        this._announceToken++;
        this.isResting = false;
        this.currentExerciseIndex = 0;
        this.currentTime = 0;
        this.totalElapsedTime = 0;
        this._resolveSetExercises(); // re-sync exercises to currentSetIndex
        this.startBtn.style.display = 'flex';
        this.pauseBtn.style.display = 'none';
        this.startBtn.innerHTML = '<span class="btn-icon">▶</span><span>START SET</span>';
        clearInterval(this.timer);
        this.timer = null;
        this.releaseWakeLock();
        this.resetFlags();
        this.exerciseInfo.style.display = 'block';
        this.controls.style.display = 'flex';
        document.getElementById('completionScreen').style.display = 'none';
        this.timerDisplay.classList.remove('rest-phase', 'complete-phase');
        this.updateDisplay();
        this.updateNavButtons();
        this._updateSetNavButtons();
        this._updateReminderButtons();
        this.playSound('reset');
        this.setStatus('System reset. Ready to run.');
        this.speak('Reset. Ready to start.');
    }

    resetFlags() {
        this.halfwayAnnounced = false;
        this.lastTenAnnounced = false;
        this.nextExAnnounced = false;
    }

    skipTo(index) {
        if (index < 0 || index >= this.exercises.length) return;
        // Block exercise nav on the ready screen — PREV/NEXT are for mid-session only
        if (this._isReadyScreen()) return;
        const wasRunning = this.isRunning;
        if (wasRunning) { clearInterval(this.timer); this.isRunning = false; }

        this.currentExerciseIndex = index;
        this.isResting = false;
        this.currentTime = this.exercises[index].duration;
        this.totalElapsedTime = this.exercises.slice(0, index).reduce((acc, ex) => acc + ex.duration + this.restTime, 0);
        this.resetFlags();
        this.updateDisplay();
        this.updateNavButtons();
        this._updateSetNavButtons();

        if (wasRunning) {
            this.isRunning = true;
            this.startBtn.style.display = 'none';
            this.pauseBtn.style.display = 'flex';
        }
        const ex = this.exercises[index];
        this.setStatus(`Jumped to: ${ex.name}`);
        if (wasRunning) {
            this._startExerciseTimerAfterAnnounce(
                this._exerciseAnnounceText(ex, this.currentExerciseIndex)
            );
        } else {
            this.speak(this._exerciseAnnounceText(ex, this.currentExerciseIndex));
        }
    }

    _isReadyScreen() {
        return !this.isRunning && this.currentExerciseIndex === 0 && this.currentTime === 0 && !this.isResting;
    }

    tick() {
        // Hold the workout clock while a full exercise announce is still speaking,
        // so halfway / 10s / prepare cues cannot fire mid-dictation.
        if (this._awaitingAnnounce) {
            this._lastTickTs = Date.now();
            return;
        }
        // Browsers throttle background-tab intervals to ~1/min (or suspend them entirely),
        // so count elapsed wall-clock seconds instead of trusting one call per second.
        const steps = Math.floor((Date.now() - this._lastTickTs) / 1000);
        if (steps < 1) return;
        this._lastTickTs += steps * 1000;
        for (let i = steps; i > 0 && this.isRunning; i--) {
            this._suppressCues = i > 1; // only the final (current) second gets sound/voice
            this._step();
        }
        this._suppressCues = false;
    }

    _step() {
        this.currentTime--;
        this.totalElapsedTime++;

        if (this.isResting) {
            if (this.currentTime <= 0) {
                this.isResting = false;
                this.currentExerciseIndex++;
                // Reminder advanced the set mid-session — stop here instead of continuing
                if (this.currentSetIndex !== this.activeSetIndex) {
                    this.completeSet();
                    return;
                }
                if (this.currentExerciseIndex >= this.exercises.length) {
                    this.completeSet();
                    return;
                }
                this.currentTime = this.exercises[this.currentExerciseIndex].duration;
                this.resetFlags();
                const ex = this.exercises[this.currentExerciseIndex];
                this.playSound('start');
                this.setStatus(`Running: ${ex.name}`);
                this._startExerciseTimerAfterAnnounce(
                    this._exerciseAnnounceText(ex, this.currentExerciseIndex)
                );
            }
        } else {
            const ex = this.exercises[this.currentExerciseIndex];
            const half = Math.floor(ex.duration / 2);

            if (ex.duration > 20 && this.currentTime === half && !this.halfwayAnnounced) {
                this.speak('Halfway there.'); this.halfwayAnnounced = true;
            }
            if (ex.duration > 20 && this.currentTime === 10 && !this.lastTenAnnounced) {
                this.speak('10 seconds left.'); this.lastTenAnnounced = true;
            }
            if (this.currentTime <= 3 && this.currentTime > 0) {
                this.playSound('beep');
                if (this.voiceEnabled) this.speak(String(this.currentTime));
            }

            if (this.currentTime <= 0) {
                this.playSound('complete');
                const isLastExercise = this.currentExerciseIndex === this.exercises.length - 1;
                this.speak(isLastExercise ? 'Prepare for next iteration.' : 'Prepare for next exercise.');
                this.isResting = true;
                this.currentTime = this.restTime;
                this.resetFlags();
                this.setStatus(`REST - next: ${this.exercises[this.currentExerciseIndex + 1]?.name || 'final'}`);
            }
        }
        this.updateDisplay();
    }

    buildProgressBar(pct, width = 24) {
        const filled = Math.round((pct / 100) * width);
        const empty = width - filled;
        return `[${'█'.repeat(filled)}${'░'.repeat(empty)}] ${pct}%`;
    }

    updateDisplay() {
        const mins = String(Math.floor(this.currentTime / 60)).padStart(2, '0');
        const secs = String(this.currentTime % 60).padStart(2, '0');
        if (this.timerText) this.timerText.textContent = `${mins}:${secs}`;

        const eMins = String(Math.floor(this.totalElapsedTime / 60)).padStart(2, '0');
        const eSecs = String(this.totalElapsedTime % 60).padStart(2, '0');
        this.statElapsed.textContent = `${eMins}:${eSecs}`;

        if (this.isResting) {
            this.timerDisplay.classList.add('rest-phase');
            this.timerDisplay.classList.remove('active-phase');
            if (this.timerLabel) this.timerLabel.textContent = '// REST - recovering...';
            this.sectionBadge.textContent = '⏸  REST PERIOD';

            const nextIdx = this.currentExerciseIndex + 1;
            if (nextIdx < this.exercises.length) {
                const next = this.exercises[nextIdx];
                this.exerciseEmoji.textContent = next.emoji;
                this.exerciseName.textContent = next.name;
                this.exerciseSubtitle.textContent = `// ${next.subtitle}`;
                this.exerciseDescription.textContent = `NEXT UP: ${next.description}`;
            }

            const pct = Math.round(((this.restTime - this.currentTime) / this.restTime) * 100);
            this.progressText.textContent = this.buildProgressBar(pct);
            this.statCurrent.textContent = String(this.currentExerciseIndex + 1).padStart(2, '0');

        } else if (!this.isRunning && this.currentExerciseIndex === 0 && this.currentTime === 0) {
            const set = SETS[this.currentSetIndex];
            this.sectionBadge.textContent = '⚙️  READY TO BOOT';
            this.exerciseEmoji.textContent = '🖥️';
            this.exerciseName.textContent = `Set ${set.number} — ${set.name}`;
            this.exerciseSubtitle.textContent = `// ${this.exercises.length} exercises`;
            this.exerciseDescription.textContent = `${this.exercises.map(e => e.name).join(' → ')}. Click START SET to begin.`;
            this.progressText.textContent = this.buildProgressBar(0);
            this.statCurrent.textContent = '00';

            const rs = this.reminder.state;
            if (rs === 'running') {
                const m = String(Math.floor(this.reminder.currentSeconds / 60)).padStart(2, '0');
                const s = String(this.reminder.currentSeconds % 60).padStart(2, '0');
                if (this.timerText) this.timerText.textContent = `${m}:${s}`;
                if (this.timerLabel) this.timerLabel.textContent = '// stretch reminder running...';
                this.timerDisplay.classList.remove('rest-phase');
                this.timerDisplay.classList.add('active-phase');
            } else if (rs === 'paused') {
                const m = String(Math.floor(this.reminder.currentSeconds / 60)).padStart(2, '0');
                const s = String(this.reminder.currentSeconds % 60).padStart(2, '0');
                if (this.timerText) this.timerText.textContent = `${m}:${s}`;
                if (this.timerLabel) this.timerLabel.textContent = '// stretch reminder paused';
                this.timerDisplay.classList.add('rest-phase');
                this.timerDisplay.classList.remove('active-phase');
            } else if (rs === 'fired') {
                if (this.timerText) this.timerText.textContent = '00:00';
                if (this.timerLabel) this.timerLabel.textContent = '// time to stretch! ⏰';
                this.timerDisplay.classList.remove('rest-phase');
                this.timerDisplay.classList.add('active-phase');
            } else {
                if (this.timerText) this.timerText.textContent = '00:00';
                if (this.timerLabel) this.timerLabel.textContent = '// awaiting input...';
                this.timerDisplay.classList.remove('rest-phase', 'active-phase');
            }
        } else {
            this.timerDisplay.classList.remove('rest-phase');
            this.timerDisplay.classList.add('active-phase');
            const ex = this.exercises[this.currentExerciseIndex];
            const pos = this.currentExerciseIndex + 1;
            if (this.timerLabel) this.timerLabel.textContent = `// exercise ${pos} of ${this.exercises.length} running...`;
            this.sectionBadge.textContent = ex.section;
            this.exerciseEmoji.textContent = ex.emoji;
            this.exerciseName.textContent = ex.name;
            this.exerciseSubtitle.textContent = `// ${ex.subtitle}`;
            this.exerciseDescription.textContent = ex.description;

            const pct = Math.round(((ex.duration - this.currentTime) / ex.duration) * 100);
            this.progressText.textContent = this.buildProgressBar(pct);
            // Show position within the set (1..N), not the catalog exercise number
            this.statCurrent.textContent = String(pos).padStart(2, '0');
        }
    }

    updateNavButtons() {
        // On the ready screen, PREV/NEXT must stay disabled so users can't
        // pre-jump into a set and then hit START → "Resuming" mid-set.
        const atReady = this._isReadyScreen();
        this.prevBtn.disabled = atReady || this.currentExerciseIndex === 0;
        this.nextBtn.disabled = atReady || this.currentExerciseIndex === this.exercises.length - 1;
    }

    completeSet() {
        this._suppressCues = false; // completion cues always play, even during catch-up
        clearInterval(this.timer);
        this.isRunning = false;
        this.releaseWakeLock();
        this.timerDisplay.classList.remove('rest-phase', 'active-phase');

        // Always return reminder to idle so Start begins a full interval after the set
        // (covers natural complete + skip; clears fired/paused/partial countdowns).
        this._clearNagTimer();
        this.reminder.reset();

        const mins = String(Math.floor(this.totalElapsedTime / 60)).padStart(2, '0');
        const secs = String(this.totalElapsedTime % 60).padStart(2, '0');
        const setName = SETS[this.activeSetIndex].name;
        const isLastSet = this.activeSetIndex === SETS.length - 1;

        this.playSound('complete');
        this.notifications.sendCustomNotification(
            'DevStretch Plus Set Complete! 🎉',
            `${setName} finished in ${mins}:${secs}. git push --body.`
        );

        if (isLastSet) {
            // All sets done — show full reboot/completion screen
            this.timerDisplay.classList.add('complete-phase');
            this.exerciseInfo.style.display = 'none';
            this.controls.style.display = 'none';
            document.getElementById('completionTime').textContent = `${mins}:${secs}`;
            document.getElementById('completionScreen').style.display = 'block';
            this.progressText.textContent = this.buildProgressBar(100);
            this.speak(`All sets complete! ${setName} done. Excellent work, developer.`);
            this.setStatus(`ALL SETS COMPLETE — ${setName} finished in ${mins}:${secs}`);
            this._updateSetNavButtons();
            this._updateReminderButtons(); // session over — unlock reminder
        } else {
            // More sets remain — advance to next set and return to ready state
            const nextIndex = this.activeSetIndex + 1;
            this.currentSetIndex = nextIndex;
            this._resolveSetExercises();
            this.updateSetDisplay();

            this.isResting = false;
            this.currentExerciseIndex = 0;
            this.currentTime = 0;
            this.totalElapsedTime = 0;
            this.startBtn.style.display = 'flex';
            this.pauseBtn.style.display = 'none';
            this.startBtn.innerHTML = '<span class="btn-icon">▶</span><span>START SET</span>';
            this.resetFlags();
            this.exerciseInfo.style.display = 'block';
            this.controls.style.display = 'flex';
            this.timerDisplay.classList.remove('complete-phase');
            this.updateDisplay();
            this.updateNavButtons();
            this._updateSetNavButtons();
            this._updateReminderButtons(); // back on ready screen — unlock reminder

            const nextName = SETS[nextIndex].name;
            if (this.autoStart) {
                // Chain hands-free: start the inter-set reminder, which auto-starts the next set when it fires
                this.speak(`${setName} complete! Up next: ${nextName}. Reminder countdown started.`);
                this._reminderStart(); // owns its own status line
            } else {
                this.speak(`${setName} complete. Excellent work! Up next: ${nextName}. Click Start Set when ready.`);
                this.setStatus(`SET COMPLETE — advancing to Set ${SETS[nextIndex].number}: ${nextName}`);
            }
        }
    }

    playSound(type) {
        if (!this.soundEnabled || this._suppressCues) return;
        const sound = this.sounds[type];
        if (!sound) return;
        try {
            sound.currentTime = 0; // restart so overlapping cues (3-2-1 beeps) actually play
            const playPromise = sound.play();
            if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(() => {}); // ignore AbortError / autoplay blocks
            }
        } catch (e) {}
    }

    // Spoken intro for an exercise: name + subtitle + full description (natural prose).
    _exerciseAnnounceText(ex, index) {
        const parts = [`Exercise ${index + 1}: ${ex.name}`];
        if (ex.subtitle) parts.push(ex.subtitle);
        if (ex.description) parts.push(String(ex.description).trim());
        return parts
            .map(p => String(p).replace(/\s+/g, ' ').trim().replace(/[.]+$/, ''))
            .filter(Boolean)
            .join('. ') + '.';
    }

    // Freeze / delay the workout interval until the exercise announce utterance ends.
    _startExerciseTimerAfterAnnounce(text) {
        this._awaitingAnnounce = true;
        const token = ++this._announceToken;
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
        return this.speak(text).then(() => {
            if (token !== this._announceToken) return; // superseded by pause/reset/another announce
            this._awaitingAnnounce = false;
            if (!this.isRunning) return;
            this._lastTickTs = Date.now();
            this.timer = setInterval(() => this.tick(), 1000);
        });
    }

    _finishSpeakWait() {
        if (this._speakTimer) {
            clearTimeout(this._speakTimer);
            this._speakTimer = null;
        }
        const done = this._speakDone;
        this._speakDone = null;
        if (done) done();
    }

    speak(text, { force = false } = {}) {
        if ((!this.voiceEnabled && !force) || this._suppressCues) {
            return Promise.resolve();
        }
        if (!window.speechSynthesis) return Promise.resolve();

        // Chrome/Edge often clip the start of an utterance when speak() runs in the
        // same turn as cancel(). Coalesce rapid cues so only the latest text speaks.
        this._finishSpeakWait(); // resolve any superseded waiter (incl. pending 50ms defer)
        window.speechSynthesis.cancel();

        return new Promise((resolve) => {
            const u = new SpeechSynthesisUtterance(text);
            const voice = this.selectedVoice;
            const preset = VOICE_PRESETS[this.presetId] || VOICE_PRESETS.default;
            u.lang = (voice && voice.lang) ? voice.lang : 'en-US';
            u.rate = preset.rate;
            u.pitch = preset.pitch;
            if (voice) u.voice = voice;

            let settled = false;
            const finish = () => {
                if (settled) return;
                settled = true;
                if (this._speakDone === finish) this._speakDone = null;
                resolve();
            };
            this._speakDone = finish;
            u.onend = finish;
            u.onerror = finish; // cancel() / interrupt also lands here

            this._speakTimer = setTimeout(() => {
                this._speakTimer = null;
                window.speechSynthesis.speak(u);
            }, 50);
        });
    }

    previewVoice() {
        // Preview speaks once even when VOX:OFF; leave the toggle unchanged.
        this.speak('Voice preview.', { force: true });
    }

    _loadVoicePrefs() {
        this.selectedVoiceURI = null;
        this.presetId = 'default';
        try {
            const raw = localStorage.getItem(VOICE_STORAGE_KEY);
            if (!raw) return;
            const data = JSON.parse(raw);
            if (!data || data.v !== 1) return;
            if (typeof data.voiceURI === 'string' && data.voiceURI) {
                this.selectedVoiceURI = data.voiceURI;
            }
            if (typeof data.presetId === 'string' && VOICE_PRESETS[data.presetId]) {
                this.presetId = data.presetId;
            }
        } catch (e) {
            // Corrupt JSON / private mode — keep catalog defaults for the session.
        }
    }

    _saveVoicePrefs() {
        try {
            localStorage.setItem(VOICE_STORAGE_KEY, JSON.stringify({
                v: 1,
                voiceURI: this.selectedVoiceURI || null,
                presetId: this.presetId
            }));
        } catch (e) {
            // Quota / private mode — keep in-memory selection for the session.
        }
    }

    _isPreferredVendor(voice) {
        const hay = `${voice.name} ${voice.voiceURI || ''}`;
        return /Microsoft|Google/i.test(hay);
    }

    _sortEnglishVoices(voices) {
        return voices.slice().sort((a, b) => {
            const aPref = this._isPreferredVendor(a) ? 0 : 1;
            const bPref = this._isPreferredVendor(b) ? 0 : 1;
            if (aPref !== bPref) return aPref - bPref;
            return a.name.localeCompare(b.name);
        });
    }

    _pickDefaultVoice(englishVoices) {
        for (const name of DEFAULT_VOICE_NAMES) {
            const match = englishVoices.find(v => v.name.includes(name));
            if (match) return match;
        }
        return englishVoices[0] || null;
    }

    _refreshVoices() {
        if (!window.speechSynthesis) return;
        const all = window.speechSynthesis.getVoices() || [];
        this._englishVoices = this._sortEnglishVoices(
            all.filter(v => (v.lang || '').toLowerCase().startsWith('en'))
        );

        let resolved = null;
        if (this.selectedVoiceURI) {
            resolved = this._englishVoices.find(v => v.voiceURI === this.selectedVoiceURI)
                || all.find(v => v.voiceURI === this.selectedVoiceURI)
                || null;
        }
        if (!resolved) {
            // Saved URI missing from this browser — fall back without rewriting storage
            // until the user explicitly picks a voice again.
            resolved = this._pickDefaultVoice(this._englishVoices);
        }
        this.selectedVoice = resolved;
        if (resolved && !this.selectedVoiceURI) {
            this.selectedVoiceURI = resolved.voiceURI;
        }
        this._populateVoiceSelect();
    }

    _populateVoiceSelect() {
        if (!this.voiceSelect) return;
        const voices = this._englishVoices;
        const previous = this.voiceSelect.value;
        this.voiceSelect.innerHTML = '';

        if (!voices.length) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = 'Browser default';
            this.voiceSelect.appendChild(opt);
            this.voiceSelect.disabled = true;
            return;
        }

        this.voiceSelect.disabled = false;
        for (const voice of voices) {
            const opt = document.createElement('option');
            opt.value = voice.voiceURI;
            const vendor = this._isPreferredVendor(voice) ? ' ★' : '';
            opt.textContent = `${voice.name}${vendor} (${voice.lang})`;
            this.voiceSelect.appendChild(opt);
        }

        const targetURI = (this.selectedVoice && this.selectedVoice.voiceURI)
            || this.selectedVoiceURI
            || previous;
        if (targetURI && voices.some(v => v.voiceURI === targetURI)) {
            this.voiceSelect.value = targetURI;
        } else {
            this.voiceSelect.selectedIndex = 0;
        }
    }

    _onVoiceSelectChange() {
        if (!this.voiceSelect) return;
        const uri = this.voiceSelect.value;
        const voice = this._englishVoices.find(v => v.voiceURI === uri) || null;
        this.selectedVoice = voice;
        this.selectedVoiceURI = voice ? voice.voiceURI : uri || null;
        this._saveVoicePrefs();
    }

    _onPresetSelectChange() {
        if (!this.presetSelect) return;
        const id = this.presetSelect.value;
        this.presetId = VOICE_PRESETS[id] ? id : 'default';
        this._saveVoicePrefs();
    }

    toggleSound() {
        this.soundEnabled = !this.soundEnabled;
        this.soundToggle.textContent = this.soundEnabled ? '🔊 SND:ON' : '🔇 SND:OFF';
        this.soundToggle.classList.toggle('toggle-on', this.soundEnabled);
    }

    toggleVoice() {
        this.voiceEnabled = !this.voiceEnabled;
        this.voiceToggle.textContent = this.voiceEnabled ? '🎤 VOX:ON' : '🔕 VOX:OFF';
        this.voiceToggle.classList.toggle('toggle-on', this.voiceEnabled);
        if (this.voiceEnabled) {
            this.speak('Voice guidance enabled.');
        } else {
            this._finishSpeakWait();
            window.speechSynthesis.cancel();
        }
    }

    toggleAutoStart() {
        this.autoStart = !this.autoStart;
        this.autoStartToggle.textContent = this.autoStart ? '🔁 AUTO:ON' : '🔁 AUTO:OFF';
        this.autoStartToggle.classList.toggle('toggle-on', this.autoStart);
        this.setStatus(this.autoStart
            ? 'Auto-start ON: reminder fires → next set begins, set ends → reminder restarts.'
            : 'Auto-start OFF: start each set and reminder yourself.');
    }

    _isSetSessionActive() {
        // Lock reminder while a set is running or paused mid-set. Ready + completion are idle.
        if (this.isRunning) return true;
        const completion = document.getElementById('completionScreen');
        if (completion && completion.style.display === 'block') return false;
        if (this._isReadyScreen()) return false;
        return this.currentExerciseIndex > 0 || this.currentTime > 0 || this.isResting;
    }

    async _reminderStart() {
        if (this._isSetSessionActive()) return;
        const mins = parseInt(this.reminderSelect.value);
        this._clearNagTimer(); // always kill any pending nag before starting a fresh cycle
        // Only resume an explicit user Pause. Idle/fired (and any leftover after a
        // set) always start a fresh full interval from the selected minutes.
        if (this.reminder.state === 'paused' && this.reminder.currentSeconds > 0) {
            this.reminder.resume();
        } else {
            await this.notifications.requestPermission();
            this.reminder.start(mins);
        }
        this._updateReminderButtons();
        this.setStatus(`Stretch reminder started: ${mins} min countdown`);
    }

    _reminderPause() {
        if (this._isSetSessionActive()) return;
        this.reminder.pause();
        this._updateReminderButtons();
        this.setStatus('Stretch reminder paused.');
    }

    _reminderReset() {
        if (this._isSetSessionActive()) return;
        this._clearNagTimer();
        this.reminder.reset();
        this._updateReminderButtons();
        this.updateDisplay();
        this.setStatus('Stretch reminder dismissed.');
    }

    _updateReminderButtons() {
        const s = this.reminder.state;
        const setBusy = this._isSetSessionActive();
        this.remStartBtn.disabled = setBusy || s === 'running';
        this.remStartBtn.textContent = s === 'paused' ? '▶ RESUME' : '▶ START';
        this.remPauseBtn.disabled = setBusy || s !== 'running';
        this.remResetBtn.disabled = setBusy || s === 'idle';
        if (this.reminderSelect) this.reminderSelect.disabled = setBusy;
        this.remStartBtn.classList.toggle('rem-active', !setBusy && s !== 'running');
        this.remPauseBtn.classList.toggle('rem-active', !setBusy && s === 'running');
    }

    _onReminderComplete() {
        this.notifications.sendCustomNotification(
            'Time to Stretch! 🧘',
            `Up next: ${SETS[this.currentSetIndex].name}. Stand up and stretch!`
        );
        this._updateReminderButtons();

        if (this.isRunning) {
            // Set is in progress — just notify; let it finish naturally
            this.playSound('complete');
            this.speak('Time to stretch! Finish this exercise, then rest.');
            this.setStatus('⏰ Stretch time! Finishing current exercise first...');
        } else if (this.autoStart) {
            // Auto-start the queued set only when auto-start is enabled
            this.start();
        } else {
            // Manual mode — notify and nag, wait for the user to click START SET
            this.playSound('bell');
            this.speak(`Time to stretch! ${SETS[this.currentSetIndex].name} is ready when you are.`);
            this.setStatus('⏰ Stretch time! Click START SET, or ↺ to dismiss (nag in 3 min)');
            this._startNagTimer();
        }
    }

    _startNagTimer() {
        this._clearNagTimer();
        this._nagTimer = setTimeout(() => this._fireNag(), 3 * 60 * 1000);
    }

    _fireNag() {
        if (this.isRunning) { this._nagTimer = null; return; }
        this.playSound('complete');
        this.speak(`Still time to stretch! ${SETS[this.currentSetIndex].name} is waiting for you.`);
        this.setStatus(`⏰ Reminder: stretch time! Click START SET, or ↺ to dismiss`);
        this.notifications.sendCustomNotification(
            '🧘 Still time to stretch!',
            `${SETS[this.currentSetIndex].name} is waiting. Start when ready.`
        );
        this._nagTimer = setTimeout(() => this._fireNag(), 3 * 60 * 1000);
    }

    _clearNagTimer() {
        if (this._nagTimer) { clearTimeout(this._nagTimer); this._nagTimer = null; }
    }
    _resolveSetExercises() {
        const set = SETS[this.currentSetIndex];
        this.exercises = set.exercises
            .map(num => EXERCISES.find(e => e.number === num))
            .filter(Boolean);
    }

    updateSetDisplay() {
        const set = SETS[this.currentSetIndex];
        if (this.setLabel) this.setLabel.textContent = `SET ${set.number} / ${SETS.length}`;
        if (this.setName)  this.setName.textContent  = set.name;
        // Only update stats when not mid-session (running session owns the stats panel)
        if (!this.isRunning) {
            const totalSetTime = this.exercises.reduce((acc, ex) => acc + ex.duration, 0)
                               + (this.exercises.length - 1) * this.restTime;
            if (this.statTotal)     this.statTotal.textContent     = this.exercises.length;
            if (this.statTotalTime) this.statTotalTime.textContent = `~${Math.ceil(totalSetTime / 60)}m`;
        }
    }

    skipSet() {
        const inProgress = this.currentExerciseIndex > 0 || this.currentTime > 0;
        if (!inProgress) return;
        clearInterval(this.timer);
        this.isRunning = false;
        this._suppressCues = false;
        // Belt-and-suspenders: wipe reminder before completeSet so leftover
        // seconds cannot flash/resume if announce or UI races the reset.
        this._clearNagTimer();
        this.reminder.reset();
        this.speak('Skipping to set complete.');
        this.completeSet();
    }

    _prevSet() {
        if (this.isRunning || this.currentExerciseIndex > 0 || this.currentTime > 0) return;
        this.currentSetIndex = (this.currentSetIndex - 1 + SETS.length) % SETS.length;
        this._resolveSetExercises();
        this.updateSetDisplay();
        this.updateDisplay();
    }

    _nextSet() {
        if (this.isRunning || this.currentExerciseIndex > 0 || this.currentTime > 0) return;
        this.currentSetIndex = (this.currentSetIndex + 1) % SETS.length;
        this._resolveSetExercises();
        this.updateSetDisplay();
        this.updateDisplay();
    }

    _updateSetNavButtons() {
        const locked = this.isRunning || this.currentExerciseIndex > 0 || this.currentTime > 0;
        if (this.setPrevBtn) this.setPrevBtn.disabled = locked;
        if (this.setNextBtn) this.setNextBtn.disabled = locked;
        // SKIP SET: only available while the set is actively running
        if (this.skipSetBtn) this.skipSetBtn.disabled = !this.isRunning;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-app-version]').forEach(el => {
        el.textContent = `v${APP_VERSION}`;
    });

    const notifStatus = document.getElementById('bootNotifStatus');
    if (notifStatus && 'Notification' in window) {
        const p = Notification.permission;
        if (p === 'granted') {
            notifStatus.textContent = '✓ OK';
            notifStatus.className = 'ok';
        } else if (p === 'denied') {
            notifStatus.textContent = '✗ denied';
            notifStatus.className = 'warn';
        }
        // 'default' = not yet asked — keep the existing ⚠ permission req
    }

    fetch('exercises.json')
        .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        })
        .then(data => {
            EXERCISES = data.exercises;
            SETS = data.sets;

            const subtitle = document.querySelector('.app-subtitle');
            if (subtitle) {
                subtitle.textContent = `// antiburnout protocol — ${SETS.length} progressive sets`;
            }

            window.workoutTimer = new WorkoutTimer();

            // Manifest shortcut: /?action=start
            const params = new URLSearchParams(window.location.search);
            if (params.get('action') === 'start') {
                window.workoutTimer.start();
            }
        })
        .catch(err => {
            console.error('Failed to load exercises.json:', err);
            const statusLine = document.getElementById('statusLine');
            if (statusLine) statusLine.textContent = '> FATAL: failed to load exercise data. Hard-refresh (Ctrl+Shift+R).';
        });
});