// Snake's Bizarre Adventure: a snake fight against DIO.
(function () {
	'use strict';

	// ---------------------------------------------------------------- config

	var COLS = 20, ROWS = 20, CELL = 20;
	var W = COLS * CELL, H = ROWS * CELL;
	var BORDER_COLORS = ['#40E0D0', '#808080', '#D2691E', '#FF4500', '#66CDAA', '#8A2BE2', '#B22222', '#0BD9F7'];
	var DIRS = {
		up: { x: 0, y: -1 },
		down: { x: 0, y: 1 },
		left: { x: -1, y: 0 },
		right: { x: 1, y: 0 }
	};
	var OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
	var FIGHT_MS = 180000; // one continuous 3-minute fight
	var STAGE_MS = 60000;  // DIO gets tougher every minute
	var STAGES = 3;
	var ROLLER_WARN_MS = 3000;
	var ROLLER_DROP_MS = 300;
	var ROLLER_CRASH_MS = 1100;
	var ROLLERS_PER_FIGHT = 3;
	var ROLLER_LATE_DODGE_BONUS = 20000; // dodge one in the last minute: +20 seconds
	var ROLLER_MIN_GAP_MS = 10000; // at least this long from one drop to the next
	// One Road Roller in each third of the fight, at a random point inside it.
	// The marks are on the fight clock, so time penalties pull them closer.
	function rollerMarks() {
		var marks = [], third = FIGHT_MS / ROLLERS_PER_FIGHT;
		for (var i = 0; i < ROLLERS_PER_FIGHT; i++) {
			var start = FIGHT_MS - i * third; // clock reading when this third begins
			marks.push(start - third * (0.2 + Math.random() * 0.6));
		}
		return marks;
	}
	var ROLLER_SAFE_LANES = 2;
	var BOOK_BLOCK_CHANCE = 0.2;   // Jotaro's book stops a whole ZA WARUDO knife volley
	var FINGER_TIME_BONUS = 1000;
	var START_LENGTH = 3;
	var COUNTDOWN_MS = 2100;
	var DIO_WARN_MS = 900;
	var STAR_INVULN_MS = 2000; // invincibility after grabbing the star
	var TURN_EARLY = 0.35;   // fraction of a tick after which a turn steps immediately
	var COMBO_MS = 3000;     // hit DIO again within this to build a combo
	var COMBO_MAX_BONUS = 2;

	var DIFFICULTIES = {
		easy: {
			label: 'Easy',
			desc: 'Slow snake, a gentle DIO. Crashing costs a few seconds.',
			tick: 150, minTick: 100, hp: 25,
			attackEvery: 7000, stopChance: 0.2, knives: 1, knifeSpeed: 7, knifeWarn: 1000,
			dioStopMs: 1200, dodge: 0, crashPenalty: 3, rollerPenalty: 20,
			knifePenalty: 2, powerEvery: 9000, playerStopMs: 5000, starEvery: 12000
		},
		medium: {
			label: 'Medium',
			desc: 'Faster snake, more knives, and DIO sometimes dodges.',
			tick: 120, minTick: 75, hp: 35,
			attackEvery: 5000, stopChance: 0.3, knives: 2, knifeSpeed: 9, knifeWarn: 800,
			dioStopMs: 1600, dodge: 0.2, crashPenalty: 5, rollerPenalty: 30,
			knifePenalty: 3, powerEvery: 12000, playerStopMs: 4000, starEvery: 15000
		},
		hard: {
			label: 'Hard',
			desc: 'Fast and tough. DIO dodges more, and every crash costs 6 seconds.',
			tick: 105, minTick: 70, hp: 40,
			attackEvery: 4300, stopChance: 0.35, knives: 2, knifeSpeed: 10, knifeWarn: 750,
			dioStopMs: 1800, dodge: 0.28, crashPenalty: 6, rollerPenalty: 40,
			knifePenalty: 3, powerEvery: 13000, playerStopMs: 4000, starEvery: 16000,
			knivesByStage: [2, 4, 6] // warned knives per volley, minute by minute
		}
	};

	var TAUNTS = {
		start: ['So you\'ve come to challenge me, DIO?', 'You thought it would be easy? But it was me, DIO!', 'Come closer, if you can.'],
		hit: ['A mere scratch!', 'Impudent snake!', 'You dare touch DIO?!', 'Hmph. Lucky.'],
		knives: ['MUDA MUDA MUDA!', 'Dodge THIS!', 'Knives! How many can you dodge?'],
		stop: ['ZA WARUDO!', 'TOKI WO TOMARE!'],
		dodge: ['Too slow!', 'Useless!', 'Over here, fool.'],
		low: ['How could I, DIO, have been damaged?!', 'Impossible... this cannot be!'],
		stage: ['Enough playing around!', 'Now I\'m serious!', 'You will not escape DIO!'],
		roller: ['ROAD ROLLER DA!'],
		rollerHit: ['WRYYYYY!', 'Crushed like an insect!'],
		rollerMiss: ['WHAT?! You dodged the Road Roller?!'],
		book: ['A BOOK?! You blocked my knives with a BOOK?!', 'Curse you and your reading habits, JoJo!'],
		finger: ['GAH! That star... what is this power?!', 'Star Platinum... you insolent Stand!'],
		crash: ['Crashed into yourself? How amusing.', 'The wall wins. Not you.'],
		playerStop: ['What?! You can move in stopped time?!', 'This power... it\'s the same as mine!'],
		win: ['NOOOOO! How could I, DIO, lose?!'],
		lose: ['Maybe next time you\'ll actually damage me.', 'You were never a match for DIO.',
			'WRYYYYY! Time is on MY side, JoJo!', 'Useless, useless, USELESS!',
			'Three minutes was never enough to defeat DIO!', 'Kneel before DIO, JoJo.']
	};

	var BOOK_LINES = [
		'Yare yare daze. I always keep a book on hand.',
		'Should\'ve read more, DIO. Books stop knives.',
		'A good book under the coat. Never leave home without it.'
	];

	// ----------------------------------------------------------------- state

	var canvas, ctx, overlay, els = {};
	var dioImg = new Image();
	dioImg.src = 'images/DioSource.png';
	// Jotaro's face for the snake's head, cut from the page's background art.
	var JOTARO_ART = 'https://i.ytimg.com/vi/qjwlV0sZNc4/maxresdefault.jpg';
	var JOTARO_FACE = { x: 620, y: 55, size: 170 }; // crop within the 1280x720 image
	var jotaroImg = new Image();
	jotaroImg.src = JOTARO_ART;

	var selectedDiff = 'medium';
	var hiscores = loadHiscores();
	var sfxOn = true;
	var currentSong = '';
	var lastFrame = 0;

	var s = freshState();

	function freshState() {
		return {
			mode: 'menu',          // title | menu | intro | countdown | playing | paused | victory | defeat
			pausedFrom: null,
			diff: selectedDiff,
			cfg: DIFFICULTIES[selectedDiff],
			round: 0,
			dioMaxHp: 0,
			dioHp: 0,
			lowWarned: false,
			score: 0,
			snake: [],
			dir: 'right',
			queue: [],
			grow: 0,
			grace: 0,
			dio: { x: 0, y: 0 },
			power: null,
			powerTimer: 0,
			knives: [],
			warnings: [],
			timeLeft: 0,
			tickMs: 120,
			tickAcc: 0,
			attackEvery: 5000,
			attackTimer: 0,
			knifeCount: 1,
			playerStop: 0,
			dioStop: null,
			dodgeCd: 0,
			countdown: 0,
			shake: 0,
			flash: null,
			particles: [],
			floaters: [],
			afterimages: [],
			impacts: [],
			hits: 0,
			combo: 0,
			comboT: 0,
			star: null,        // Star Finger pickup on the board
			invuln: 0,         // ms of star invincibility left
			bestCombo: 0,
			starTimer: 0,
			finger: null,      // the Star Finger animation
			bookShield: false, // this ZA WARUDO volley will be blocked by Jotaro's book
			speech: null,      // Jotaro's speech bubble
			stage: 0,
			roller: null,      // the Road Roller attack while it is happening
			rollerMarks: [],   // fight-clock readings (ms left) at which Road Rollers drop
			rollerCool: 0,     // ms until another Road Roller may drop
			dioHpGhost: 0,  // trails behind dioHp to show the chunk just lost
			ghostDelay: 0,
			borderColor: '#0000FF'
		};
	}

	// -------------------------------------------------------------- helpers

	function rand(n) { return Math.floor(Math.random() * n); }
	function pick(list) { return list[rand(list.length)]; }
	function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
	function same(a, b) { return a.x === b.x && a.y === b.y; }
	function manhattan(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
	function head() { return s.snake[0]; }
	function inBoard(x, y) { return x >= 0 && y >= 0 && x < COLS && y < ROWS; }

	function onSnake(x, y) {
		for (var i = 0; i < s.snake.length; i++) {
			if (s.snake[i].x === x && s.snake[i].y === y) return i;
		}
		return -1;
	}

	function freeCell(minDistFromHead) {
		var h = head();
		for (var tries = 0; tries < 400; tries++) {
			var c = { x: rand(COLS), y: rand(ROWS) };
			if (onSnake(c.x, c.y) >= 0) continue;
			if (s.power && same(c, s.power)) continue;
			if (h && manhattan(c, h) < minDistFromHead) continue;
			return c;
		}
		for (var y = 0; y < ROWS; y++) {
			for (var x = 0; x < COLS; x++) {
				if (onSnake(x, y) < 0) return { x: x, y: y };
			}
		}
		return { x: 0, y: 0 };
	}

	function loadHiscores() {
		try {
			var saved = JSON.parse(localStorage.getItem('phansaSnakeHiscores') || '{}');
			return { easy: saved.easy || 0, medium: saved.medium || 0, hard: saved.hard || 0 };
		} catch (e) {
			return { easy: 0, medium: 0, hard: 0 };
		}
	}

	function saveHiscore() {
		var isNew = s.score > hiscores[s.diff];
		if (isNew) {
			hiscores[s.diff] = s.score;
			try { localStorage.setItem('phansaSnakeHiscores', JSON.stringify(hiscores)); } catch (e) { /* storage blocked */ }
		}
		return isNew;
	}

	function hitPower() {
		var dmg = Math.min(5, 1 + Math.floor(Math.max(0, s.snake.length - START_LENGTH) / 4));
		if (s.playerStop > 0) dmg += 1;
		return dmg;
	}

	// ---------------------------------------------------------------- audio

	var actx = null;
	function audioCtx() {
		if (!actx) {
			var AC = window.AudioContext || window.webkitAudioContext;
			if (AC) actx = new AC();
		}
		if (actx && actx.state === 'suspended') actx.resume();
		return actx;
	}

	function tone(freq, dur, type, vol, slideTo, delay) {
		var a = audioCtx();
		if (!a) return;
		var t0 = a.currentTime + (delay || 0);
		var o = a.createOscillator();
		var g = a.createGain();
		o.type = type || 'square';
		o.frequency.setValueAtTime(freq, t0);
		if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
		g.gain.setValueAtTime(vol || 0.08, t0);
		g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
		o.connect(g);
		g.connect(a.destination);
		o.start(t0);
		o.stop(t0 + dur + 0.02);
	}

	function sfx(name) {
		if (!sfxOn) return;
		switch (name) {
			case 'hit': tone(520, 0.09, 'square', 0.07, 1040); break;
			case 'bighit': tone(330, 0.12, 'square', 0.09, 1320); tone(990, 0.1, 'triangle', 0.06, 1980, 0.06); break;
			case 'hurt': tone(220, 0.3, 'sawtooth', 0.09, 70); break;
			case 'cut': tone(900, 0.12, 'square', 0.06, 200); break;
			case 'warn': tone(1200, 0.05, 'square', 0.04); tone(1200, 0.05, 'square', 0.04, null, 0.1); break;
			case 'zawarudo': tone(90, 1.0, 'sawtooth', 0.1, 40); tone(180, 0.9, 'triangle', 0.06, 60); break;
			case 'resume': tone(60, 0.3, 'sine', 0.08, 240); break;
			case 'timestop': tone(1600, 0.7, 'sine', 0.08, 160); tone(800, 0.7, 'triangle', 0.05, 80, 0.05); break;
			case 'spawn': tone(1320, 0.06, 'triangle', 0.05); tone(1760, 0.08, 'triangle', 0.05, null, 0.07); break;
			case 'deflect': tone(1800, 0.06, 'square', 0.05, 2600); break;
			case 'dodge': tone(700, 0.12, 'sine', 0.05, 300); break;
			case 'count': tone(660, 0.08, 'square', 0.05); break;
			case 'go': tone(990, 0.2, 'square', 0.06, 1320); break;
			case 'win': [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i === 3 ? 0.5 : 0.14, 'square', 0.06, null, i * 0.13); }); break;
			case 'stage': tone(150, 0.25, 'sawtooth', 0.08, 300); tone(300, 0.3, 'square', 0.05, 150, 0.2); break;
			case 'rumble': tone(55, 1.2, 'sawtooth', 0.09, 70); tone(82, 1.2, 'square', 0.04, 60, 0.1); break;
			case 'crush': tone(120, 0.6, 'sawtooth', 0.14, 30); tone(60, 0.8, 'square', 0.1, 25, 0.05); break;
			case 'dodged': tone(660, 0.1, 'square', 0.06, 990); tone(990, 0.15, 'square', 0.06, 1320, 0.1); break;
			case 'finger': tone(500, 0.18, 'sawtooth', 0.07, 2400); tone(1200, 0.12, 'square', 0.05, 3000, 0.05); break;
			case 'defeat': tone(392, 0.25, 'sawtooth', 0.07, 330); tone(311, 0.3, 'sawtooth', 0.07, 262, 0.25); tone(196, 0.9, 'sawtooth', 0.08, 98, 0.55); break;
			case 'tick': tone(1800, 0.03, 'square', 0.03); break;
			case 'tock': tone(1300, 0.03, 'square', 0.03); break;
		}
	}

	// ---------------------------------------------------------------- music

	// Fan uploads on SoundCloud get taken down from time to time, so every song
	// falls back to the next one if it fails to load.
	var TRACKS = {
		'Stardust Crusaders': '1727508360', // STAND PROUD (TV-length opening)
		'Fighting Gold': '590984439',      // Fighting Gold, uploaded by Yuzuki
		'Kpop': '209600639'                // Without U remix, by tacoemoji
	};
	var DEFAULT_MUSIC_VOLUME = 40;
	var MUSIC_TIMEOUT_MS = 10000;
	var musicLoadTimer = null;
	var failedSongs = {};
	var musicReady = false;   // the current player has fired READY
	var introSongTries = 0;   // reloads of STAND PROUD during one intro
	var preloadReady = false; // the paused STAND PROUD player waiting in the background is ready
	var preloadTimer = null;

	function musicWidget() {
		var frame = document.getElementById('music');
		if (!frame || !window.SC || !SC.Widget) return null;
		try { return SC.Widget(frame); } catch (e) { return null; }
	}

	function setMusicStatus(text) { els.musicStatus.textContent = text; }

	function musicVolume() { return Number(els.musicVolume.value); }

	function setMusicVolume(v) {
		els.musicVolume.value = v;
		els.musicVolumeText.textContent = v + '%';
		var widget = musicWidget();
		if (widget) widget.setVolume(v);
		var waiting = document.getElementById('introPreload');
		if (waiting && preloadReady && window.SC) { try { SC.Widget(waiting).setVolume(v); } catch (e) { /* not ready */ } }
		try { localStorage.setItem('phansaSnakeVolume', String(v)); } catch (e) { /* storage blocked */ }
	}

	function loadVolumePref() {
		try {
			var v = parseInt(localStorage.getItem('phansaSnakeVolume'), 10);
			return isNaN(v) ? DEFAULT_MUSIC_VOLUME : Math.max(0, Math.min(100, v));
		} catch (e) { return DEFAULT_MUSIC_VOLUME; }
	}

	function loadMusicPref() {
		try { return localStorage.getItem('phansaSnakeMusic') !== 'off'; } catch (e) { return true; }
	}

	function saveMusicPref(on) {
		try { localStorage.setItem('phansaSnakeMusic', on ? 'on' : 'off'); } catch (e) { /* storage blocked */ }
	}

	function stopMusic() {
		var frame = document.getElementById('music');
		if (frame) frame.remove();
		clearTimeout(musicLoadTimer);
		currentSong = '';
		musicReady = false;
	}

	function updateMusic() {
		var song = els.musicStyle.value;
		if (!els.musicToggle.checked) {
			stopMusic();
			setMusicStatus('');
			return;
		}
		if (document.getElementById('music') && currentSong === song) return;
		failedSongs[song] = false; // picking a song by hand always retries it
		loadSong(song, '', song === INTRO_SONG ? takePreload() : null);
	}

	function playerSrc(song, autoplay) {
		return 'https://w.soundcloud.com/player/?url=' +
			encodeURIComponent('https://api.soundcloud.com/tracks/' + TRACKS[song]) +
			'&auto_play=' + autoplay + '&hide_related=true&show_comments=false&show_user=false&show_reposts=false&visual=false';
	}

	// iPhones only let music start during a tap, and a player that is still
	// loading misses the tap. So a paused STAND PROUD player loads in the
	// background, ready to start the moment the intro (or the music) is asked for.
	function preloadIntro() {
		clearTimeout(preloadTimer);
		if (document.getElementById('introPreload') || !window.SC || !SC.Widget) return;
		preloadReady = false;
		var iframe = document.createElement('iframe');
		iframe.id = 'introPreload';
		iframe.title = 'Music player (waiting)';
		iframe.setAttribute('allow', 'autoplay');
		iframe.src = playerSrc(INTRO_SONG, false);
		document.body.appendChild(iframe);
		var widget;
		try { widget = SC.Widget(iframe); } catch (e) { return; }
		widget.bind(SC.Widget.Events.READY, function () {
			if (document.getElementById('introPreload') !== iframe) return;
			widget.setVolume(musicVolume());
			preloadReady = true;
		});
	}

	// Hands over the waiting player if it is ready, and starts loading the next one.
	function takePreload() {
		var iframe = document.getElementById('introPreload');
		if (!iframe || !preloadReady) return null;
		preloadReady = false;
		iframe.removeAttribute('id');
		clearTimeout(preloadTimer);
		preloadTimer = setTimeout(preloadIntro, 3000);
		return iframe;
	}

	function loadSong(song, note, readyFrame) {
		stopMusic();
		currentSong = song;
		var iframe = readyFrame;
		if (iframe) {
			iframe.id = 'music';
			iframe.title = 'Music player';
		} else {
			setMusicStatus((note ? note + ' ' : '') + 'Loading ' + song + '\u2026');
			iframe = document.createElement('iframe');
			iframe.id = 'music';
			iframe.title = 'Music player';
			iframe.setAttribute('allow', 'autoplay');
			iframe.src = playerSrc(song, true);
			document.body.appendChild(iframe);
		}

		var widget = musicWidget();
		if (!widget) {
			setMusicStatus('The music player could not start.');
			return;
		}
		if (readyFrame) { // already loaded: start it now, while the tap still counts
			musicReady = true;
			widget.setVolume(musicVolume());
			widget.seekTo(0);
			widget.play();
			if (song === INTRO_SONG && s.mode === 'intro') nudgeIntroSong();
		}
		var ready = !!readyFrame;
		var mine = function () { return currentSong === song && document.getElementById('music') === iframe; };
		widget.bind(SC.Widget.Events.READY, function () {
			if (!mine()) return;
			ready = true;
			musicReady = true;
			widget.setVolume(musicVolume());
			widget.getCurrentSound(function (sound) {
				if (!sound) songFailed(song);
				else {
					widget.play();
					if (song === INTRO_SONG && s.mode === 'intro') nudgeIntroSong();
				}
			});
		});
		widget.bind(SC.Widget.Events.PLAY, function () {
			if (mine()) setMusicStatus('Now playing: ' + song);
		});
		widget.bind(SC.Widget.Events.FINISH, function () { // loop
			if (!mine()) return;
			if (s.mode === 'intro' && song === INTRO_SONG) { // the song has played once: the intro is over
				endIntro();
				if (!mine()) return; // music off: the player is gone
			}
			widget.seekTo(0);
			widget.play();
		});
		widget.bind(SC.Widget.Events.ERROR, function () {
			if (mine()) songFailed(song);
		});
		if (!ready) musicLoadTimer = setTimeout(function () {
			if (!ready && mine()) songFailed(song);
		}, MUSIC_TIMEOUT_MS);
	}

	function songFailed(song) {
		// The intro always wants STAND PROUD: give it one fresh try before falling back.
		if (song === INTRO_SONG && s.mode === 'intro' && introSongTries < 1) {
			introSongTries++;
			loadSong(INTRO_SONG, '');
			return;
		}
		failedSongs[song] = true;
		var next = Object.keys(TRACKS).filter(function (name) { return !failedSongs[name]; })[0];
		if (next) {
			els.musicStyle.value = next;
			loadSong(next, song + ' is unavailable.');
		} else {
			stopMusic();
			setMusicStatus('Music is unavailable right now. Sound effects still work.');
		}
	}

	// ---------------------------------------------------------- game flow

	function newFight(diffKey) {
		selectedDiff = diffKey;
		s = freshState();
		s.diff = diffKey;
		s.cfg = DIFFICULTIES[diffKey];
		s.dioMaxHp = s.cfg.hp;
		s.dioHp = s.cfg.hp;
		s.dioHpGhost = s.cfg.hp;
		s.star = null;
		s.starTimer = s.cfg.starEvery * 0.7;
		s.invuln = 0;
		s.combo = 0;
		s.comboT = 0;
		s.bestCombo = 0;
		s.timeLeft = FIGHT_MS;
		// One Road Roller per fight, at a random moment between 0:30 and 2:30 in.
		s.rollerMarks = rollerMarks();
		s.rollerCool = 0;
		applyStage(1, false);
		s.power = null;
		s.powerTimer = s.cfg.powerEvery * 0.6;
		s.attackTimer = s.attackEvery * 0.8 + 1000;
		resetSnake();
		s.dio = freeCell(6);
		s.countdown = COUNTDOWN_MS;
		s.mode = 'countdown';
		hideOverlay();
		setTaunt(pick(TAUNTS.start));
	}

	function fightElapsed() { return FIGHT_MS - s.timeLeft; }

	// DIO escalates each minute: faster snake, more frequent attacks, more knives.
	function applyStage(n, announce) {
		var c = s.cfg;
		var r = n - 1;
		s.stage = n;
		s.tickMs = Math.max(c.minTick, Math.round(c.tick * (1 - 0.12 * r)));
		s.attackEvery = c.attackEvery * (1 - 0.15 * r);
		s.knifeCount = c.knivesByStage ? c.knivesByStage[r] : c.knives + (r >= 2 ? 1 : 0);
		if (!announce) return;
		sfx('stage');
		s.shake = 8;
		var text = n < STAGES ? 'DIO gets serious!' : s.timeLeft <= STAGE_MS ? 'FINAL MINUTE!' : 'DIO is furious!';
		floatText(W / 2, H / 2 - 20, text, '#ff5050', 26, 1400);
		setTaunt(pick(TAUNTS.stage));
		popBanner();
	}

	function resetSnake() {
		s.snake = [];
		for (var i = 0; i < START_LENGTH; i++) s.snake.push({ x: 5 - i, y: 10 });
		s.dir = 'right';
		s.queue = [];
		s.grow = 0;
		s.tickAcc = 0;
		if (s.dio && onSnake(s.dio.x, s.dio.y) >= 0) s.dio = freeCell(6);
	}

	// The mode after this one, or null after Hard.
	function nextDifficulty(key) {
		var keys = Object.keys(DIFFICULTIES);
		return keys[keys.indexOf(key) + 1] || null;
	}

	function timeUp() {
		s.knives = [];
		s.warnings = [];
		s.dioStop = null;
		s.playerStop = 0;
		s.roller = null;
		defeat();
	}

	// Losing plays a short gag (he's still a snake), then shows the card.
	function defeat() {
		s.mode = 'defeatAnim';
		s.endT = 0;
		s.endInfo = { isNew: saveHiscore(), line: pick(TAUNTS.lose) };
		setTaunt(s.endInfo.line);
		sfx('defeat');
		hideOverlay();
	}

	function showDefeatCard() {
		if (s.mode !== 'defeatAnim') return;
		s.mode = 'defeat';
		var isNew = s.endInfo.isNew, line = s.endInfo.line;
		showOverlay(
			(s.endInfo.dev ? '<p class="small">Developer preview</p>' : '') +
			'<h2>Time\'s up! DIO wins</h2>' +
			'<p class="dio-quote">&ldquo;' + line + '&rdquo; &mdash; DIO</p>' +
			'<p class="big">DIO survived with <b>' + s.dioHp + '</b> / ' + s.dioMaxHp + ' HP.</p>' +
			'<p>Score: <b>' + s.score + '</b>' + (isNew ? ' &mdash; new ' + s.cfg.label + ' hi-score!' : '') + '</p>' +
			'<div class="btn-row">' +
			'<button class="btn primary" data-action="retry">Try again</button>' +
			'<button class="btn" data-action="menu">Change mode</button></div>'
		);
	}

	function victory() {
		var next = nextDifficulty(s.diff);
		var bonus = Math.ceil(Math.max(0, s.timeLeft) / 1000) * 5;
		s.score += bonus;
		var isNew = saveHiscore();
		s.knives = [];
		s.warnings = [];
		s.dioStop = null;
		s.roller = null;
		burst(s.dio.x, s.dio.y, '#ffd400', 60);
		s.shake = 14;
		setTaunt(pick(TAUNTS.win));
		sfx('win');
		s.mode = 'ending';
		s.endT = 0;
		s.endInfo = { next: next, bonus: bonus, isNew: isNew, hits: s.hits, best: s.bestCombo };
		hideOverlay();
	}

	// After the ending animation (or a skip): the victory card.
	function showVictoryCard() {
		if (s.mode !== 'ending') return;
		s.mode = 'victory';
		var next = s.endInfo.next, bonus = s.endInfo.bonus, isNew = s.endInfo.isNew;
		showOverlay(
			(s.endInfo.dev ? '<p class="small">Developer preview</p>' : '') +
			'<h2>You defeated DIO!</h2>' +
			'<p class="dio-quote">...and he\'s human again.</p>' +
			'<p class="big">Beat him with ' + formatTime(s.timeLeft) + ' to spare on ' + s.cfg.label + '.</p>' +
			'<p>Score: <b>' + s.score + '</b> (includes +' + bonus + ' speed bonus)' +
			(isNew ? '<br>New ' + s.cfg.label + ' hi-score!' : '') + '</p>' +
			'<p class="small">Hits: ' + s.endInfo.hits + ' &middot; Best combo: x' + s.endInfo.best + '</p>' +
			'<div class="btn-row">' +
			'<button class="btn primary" data-action="retry" data-focus>Play again</button>' +
			(next ? '<button class="btn next" data-action="nextdiff">Next: ' + DIFFICULTIES[next].label + ' &rarr;</button>' :
				'<button class="btn" data-action="menu">Change mode</button>') +
			'<button class="btn" data-action="ending">&#9654; Watch ending</button></div>'
		);
	}

	function togglePause() {
		if (s.mode === 'playing' || s.mode === 'countdown') {
			s.pausedFrom = s.mode;
			s.mode = 'paused';
			showOverlay(
				'<h2>Paused</h2>' +
				'<div class="btn-row"><button class="btn primary" data-action="resume">Resume</button>' +
				'<button class="btn" data-action="menu">Quit to menu</button></div>' +
				'<p class="small">Press P, Esc or Space to resume.</p>'
			);
		} else if (s.mode === 'paused') {
			s.mode = s.pausedFrom;
			hideOverlay();
		}
	}

	// Space / Enter / tap: the "do the obvious thing" action.
	function primaryAction() {
		switch (s.mode) {
			case 'intro': endIntro(); break;
			case 'title': showMenu(); break;
			case 'ending': showVictoryCard(); break;
			case 'defeatAnim': showDefeatCard(); break;
			case 'menu': newFight(selectedDiff); break;
			case 'victory':
			case 'defeat': newFight(s.diff); break;
			case 'paused': togglePause(); break;
		}
	}

	// --------------------------------------------------------------- update

	function update(dt) {
		updateEffects(dt);
		if (s.mode === 'title') { updateTitle(dt); return; }
		if (s.mode === 'ending') {
			var before = s.endT;
			s.endT += dt;
			endingSounds(before, s.endT);
			if (s.endT >= ENDING_MS) showVictoryCard();
			return;
		}
		if (s.mode === 'defeatAnim') {
			s.endT += dt;
			if (s.endT >= DEFEAT_GAG_MS) showDefeatCard();
			return;
		}
		if (s.mode === 'intro') {
			s.introT += dt;
			// The title card stays up until STAND PROUD has played through once (its player
			// ends the intro when the song finishes); without the song it ends on time.
			var songPlaying = currentSong === INTRO_SONG && musicReady && document.getElementById('music');
			if ((s.introT >= introLength() && !songPlaying) || s.introT >= INTRO_MAX_MS) endIntro();
			return;
		}

		if (s.mode === 'countdown') {
			var before = Math.ceil(s.countdown / 700);
			s.countdown -= dt;
			var after = Math.ceil(s.countdown / 700);
			if (after !== before && after > 0) sfx('count');
			if (s.countdown <= 0) {
				s.mode = 'playing';
				sfx('go');
				floatText(W / 2, H / 2, 'FIGHT!', '#ffd400', 34, 700);
			}
			return;
		}
		if (s.mode !== 'playing') return;

		// DIO's time stop: a warning, then the player is frozen.
		var playerFrozen = false;
		if (s.dioStop) {
			s.dioStop.t -= dt;
			if (s.dioStop.phase === 'warn' && s.dioStop.t <= 0) {
				beginDioFreeze();
			} else if (s.dioStop.phase === 'freeze') {
				playerFrozen = true;
				if (s.dioStop.t <= 0) {
					s.dioStop = null;
					playerFrozen = false;
					sfx('resume');
					floatText(W / 2, H / 2, 'Time resumes', '#fff', 22, 800);
				}
			}
		}
		var dioFreeze = !!(s.dioStop && s.dioStop.phase === 'freeze');
		var youStop = s.playerStop > 0;
		var worldFrozen = youStop || dioFreeze;

		if (youStop) {
			s.playerStop -= dt;
			if (s.playerStop <= 0) {
				s.playerStop = 0;
				sfx('resume');
				floatText(W / 2, H / 2, 'Time resumes', '#fff', 22, 800);
			}
		}

		// The clock keeps running while DIO has you frozen; it stops in your time stop.
		if (!youStop) {
			s.timeLeft -= dt;
			if (s.timeLeft <= 0) {
				s.timeLeft = 0;
				timeUp();
				return;
			}
		}
		// DIO escalates each minute, or sooner if you're beating him fast:
		// phase 2 at 66% health, phase 3 at 33%.
		var stage = Math.min(STAGES, 1 + Math.floor(fightElapsed() / STAGE_MS));
		var hpFrac = s.dioHp / s.dioMaxHp;
		if (hpFrac <= 1 / 3) stage = STAGES;
		else if (hpFrac <= 2 / 3) stage = Math.max(stage, 2);
		if (stage > s.stage) applyStage(stage, true);

		// The Road Roller can't be stopped, not even by your own time stop.
		if (s.rollerCool > 0) s.rollerCool -= dt;
		if (s.roller) updateRoller(dt);
		else if (s.rollerMarks.length && s.timeLeft <= s.rollerMarks[0] && s.rollerCool <= 0 && !s.dioStop) {
			s.rollerMarks.shift();
			startRoller();
		}
		if (s.mode !== 'playing') return;

		// Snake movement on a fixed step.
		if (s.grace > 0) {
			s.grace -= dt;
		} else if (playerFrozen) {
			s.tickAcc = 0;
		} else {
			s.tickAcc += dt;
			while (s.tickAcc >= s.tickMs) {
				s.tickAcc -= s.tickMs;
				step();
				if (s.mode !== 'playing' || s.grace > 0) break;
			}
		}
		if (s.mode !== 'playing') return;

		if (s.comboT > 0 && (s.comboT -= dt) <= 0) s.combo = 0;
		if (s.invuln > 0) s.invuln -= dt;

		if (!worldFrozen) {
			updateWarnings(dt);
			moveKnives(dt);
			s.dodgeCd -= dt;
			if (!s.dioStop && !s.roller) {
				s.attackTimer -= dt;
				if (s.attackTimer <= 0) dioAttack();
			}
		}
		checkKnifeHits();

		if (s.power) {
			if (!youStop) {
				s.power.ttl -= dt;
				if (s.power.ttl <= 0) s.power = null;
			}
		} else if (!youStop) {
			s.powerTimer -= dt;
			if (s.powerTimer <= 0) spawnPower();
		}

		if (s.star) {
			if (!worldFrozen && (s.star.ttl -= dt) <= 0) s.star = null;
		} else if (!dioFreeze) {
			s.starTimer -= dt;
			if (s.starTimer <= 0) spawnStar();
		}
	}

	function step() {
		if (s.queue.length) s.dir = s.queue.shift();
		var h = head();
		var d = DIRS[s.dir];
		var nx = h.x + d.x, ny = h.y + d.y;

		if (s.invuln > 0) { // star power: wrap through walls, slip through your tail
			nx = (nx + COLS) % COLS;
			ny = (ny + ROWS) % ROWS;
		}
		if (!inBoard(nx, ny)) { crash(); return; }
		var checkLen = s.invuln > 0 ? 0 : (s.grow > 0 ? s.snake.length : s.snake.length - 1);
		for (var i = 0; i < checkLen; i++) {
			if (s.snake[i].x === nx && s.snake[i].y === ny) { crash(); return; }
		}

		s.snake.unshift({ x: nx, y: ny });
		if (s.grow > 0) s.grow -= 1; else s.snake.pop();

		if (s.power && s.power.x === nx && s.power.y === ny) pickupPower();
		if (s.star && s.star.x === nx && s.star.y === ny) { starFinger(); if (s.mode !== 'playing') return; }
		if (nx === s.dio.x && ny === s.dio.y) hitDio();
		else maybeDodge();
	}

	function crash() {
		sfx('hurt');
		s.shake = 10;
		s.flash = { color: 'rgba(255,0,0,0.35)', life: 250, max: 250 };
		var h = head();
		burst(h.x, h.y, '#2ecc40', 18);
		s.timeLeft -= s.cfg.crashPenalty * 1000;
		floatText(h.x * CELL + CELL / 2, h.y * CELL, '-' + s.cfg.crashPenalty + 's', '#ff5050', 20, 900);
		setTaunt(pick(TAUNTS.crash));
		breakCombo();
		resetSnake();
		s.grace = 600;
	}

	// Taking a hit or losing length breaks your combo.
	function breakCombo() {
		if (s.combo > 1) {
			var h = head();
			floatText(h.x * CELL + CELL / 2, h.y * CELL - 22, 'Combo broken!', '#ff8c1a', 14, 900);
		}
		s.combo = 0;
		s.comboT = 0;
	}

	function hitDio() {
		s.combo = s.comboT > 0 ? s.combo + 1 : 1;
		s.comboT = COMBO_MS;
		if (s.combo > s.bestCombo) s.bestCombo = s.combo;
		var bonus = Math.min(COMBO_MAX_BONUS, s.combo - 1);
		var dmg = hitPower() + bonus;
		s.dioHp = Math.max(0, s.dioHp - dmg);
		s.score += dmg * 10;
		s.hits += 1;
		s.grow += 1;
		var px = s.dio.x * CELL + CELL / 2, py = s.dio.y * CELL;
		burst(s.dio.x, s.dio.y, s.playerStop > 0 ? '#c77dff' : '#ffd400', 14 + dmg * 4);
		s.impacts.push({ x: px, y: py + CELL / 2, dmg: dmg, stop: s.playerStop > 0, life: 750, max: 750 });
		if (s.combo > 1) floatText(px, py - 26, 'COMBO x' + s.combo + '  +' + bonus, '#ff8c1a', 15 + Math.min(6, s.combo), 1000);
		s.afterimages.push({ x: s.dio.x, y: s.dio.y, life: 400, max: 400, hit: true });
		s.ghostDelay = 450;
		s.flash = { color: 'rgba(255,255,255,0.18)', life: 90, max: 90 };
		s.shake = 3 + dmg * 1.5;
		sfx(dmg >= 3 ? 'bighit' : 'hit');
		portraitHit();
		var color;
		do { color = pick(BORDER_COLORS); } while (color === s.borderColor);
		s.borderColor = color;

		if (s.dioHp <= 0) { victory(); return; }

		if (!s.lowWarned && s.dioHp <= s.dioMaxHp * 0.35) {
			s.lowWarned = true;
			setTaunt(pick(TAUNTS.low));
		} else if (Math.random() < 0.3) {
			setTaunt(pick(TAUNTS.hit));
		}
		s.dio = freeCell(4);
	}

	function maybeDodge() {
		if (s.cfg.dodge <= 0 || s.dodgeCd > 0 || s.playerStop > 0) return;
		var h = head();
		var vx = s.dio.x - h.x, vy = s.dio.y - h.y;
		if (Math.abs(vx) + Math.abs(vy) > 2) return;
		var d = DIRS[s.dir];
		if (d.x * vx + d.y * vy <= 0) return; // not heading toward him
		s.dodgeCd = 2500; // one roll per approach
		if (Math.random() < s.cfg.dodge) {
			teleportDio(5);
			sfx('dodge');
			setTaunt(pick(TAUNTS.dodge));
		}
	}

	function teleportDio(minDist) {
		s.afterimages.push({ x: s.dio.x, y: s.dio.y, life: 450, max: 450 });
		s.dio = freeCell(minDist);
	}

	// ----------------------------------------------------------- DIO attacks

	function dioAttack() {
		s.attackTimer = s.attackEvery * (0.8 + Math.random() * 0.4);
		if (Math.random() < s.cfg.stopChance) startDioStop();
		else throwVolley();
	}

	function throwVolley() {
		var used = {};
		var h = head();
		for (var i = 0; i < s.knifeCount; i++) {
			var lane, idx, from;
			for (var tries = 0; tries < 10; tries++) {
				lane = Math.random() < 0.5 ? 'row' : 'col';
				// The first knife usually targets the snake's current row or column.
				if (i === 0 && Math.random() < 0.6) idx = lane === 'row' ? h.y : h.x;
				else idx = rand(lane === 'row' ? ROWS : COLS);
				if (!used[lane + idx]) break;
			}
			used[lane + idx] = true;
			from = lane === 'row' ? (Math.random() < 0.5 ? 'left' : 'right') : (Math.random() < 0.5 ? 'top' : 'bottom');
			s.warnings.push({ lane: lane, idx: idx, from: from, t: s.cfg.knifeWarn, max: s.cfg.knifeWarn });
		}
		sfx('warn');
		if (Math.random() < 0.5) setTaunt(pick(TAUNTS.knives));
	}

	function updateWarnings(dt) {
		for (var i = s.warnings.length - 1; i >= 0; i--) {
			var w = s.warnings[i];
			w.t -= dt;
			if (w.t <= 0) {
				s.warnings.splice(i, 1);
				var sp = s.cfg.knifeSpeed;
				var k;
				if (w.from === 'left') k = { x: -1, y: w.idx, dx: sp, dy: 0 };
				else if (w.from === 'right') k = { x: COLS, y: w.idx, dx: -sp, dy: 0 };
				else if (w.from === 'top') k = { x: w.idx, y: -1, dx: 0, dy: sp };
				else k = { x: w.idx, y: ROWS, dx: 0, dy: -sp };
				s.knives.push(k);
			}
		}
	}

	function moveKnives(dt) {
		for (var i = s.knives.length - 1; i >= 0; i--) {
			var k = s.knives[i];
			k.x += k.dx * dt / 1000;
			k.y += k.dy * dt / 1000;
			if (k.x < -2 || k.y < -2 || k.x > COLS + 1 || k.y > ROWS + 1) s.knives.splice(i, 1);
		}
	}

	function checkKnifeHits() {
		for (var i = s.knives.length - 1; i >= 0; i--) {
			var k = s.knives[i];
			var cx = Math.round(k.x), cy = Math.round(k.y);
			if (!inBoard(cx, cy)) continue;
			var seg = onSnake(cx, cy);
			if (seg < 0) continue;
			s.knives.splice(i, 1);

			if (k.zaWarudo && s.bookShield) { // Jotaro's book takes the hit
				bookBlock(cx, cy);
				continue;
			}
			if (s.playerStop > 0 || s.invuln > 0) { // stopped time or star power: you smash knives
				s.score += 5;
				sfx('deflect');
				burst(cx, cy, '#ddd', 8);
				floatText(cx * CELL + CELL / 2, cy * CELL, 'Smashed!', '#c77dff', 14, 600);
				continue;
			}
			if (s.grace > 0) continue;

			if (seg === 0) {
				var lost = Math.min(2, s.snake.length - 2);
				if (lost > 0) s.snake.length -= lost;
				s.timeLeft -= s.cfg.knifePenalty * 1000;
				breakCombo();
				sfx('hurt');
				s.shake = 8;
				s.flash = { color: 'rgba(255,0,0,0.3)', life: 200, max: 200 };
				burst(cx, cy, '#ff5050', 14);
				floatText(cx * CELL + CELL / 2, cy * CELL, '-' + s.cfg.knifePenalty + 's', '#ff5050', 20, 900);
			} else {
				var cut = s.snake.length - seg;
				s.snake.length = Math.max(seg, 2);
				s.grow = 0;
				breakCombo();
				sfx('cut');
				s.shake = 5;
				burst(cx, cy, '#2ecc40', 10);
				floatText(cx * CELL + CELL / 2, cy * CELL, 'Cut! -' + cut, '#ff9f40', 16, 800);
			}
		}
	}

	function bookBlock(cx, cy) {
		sfx('deflect');
		s.score += 10;
		burst(cx, cy, '#f5e6c8', 10);
		floatText(cx * CELL + CELL / 2, cy * CELL, 'BLOCKED!', '#f5e6c8', 16, 800);
		if (s.bookSaid) return;
		s.bookSaid = true;
		s.speech = { text: pick(BOOK_LINES), life: 2600, max: 2600 };
		setTaunt(pick(TAUNTS.book));
	}

	function startDioStop() {
		s.dioStop = { phase: 'warn', t: DIO_WARN_MS, max: DIO_WARN_MS };
		setTaunt(pick(TAUNTS.stop));
		sfx('zawarudo');
	}

	function beginDioFreeze() {
		var ms = s.cfg.dioStopMs * (1 + 0.15 * (s.stage - 1));
		s.dioStop = { phase: 'freeze', t: ms, max: ms };
		teleportDio(6);
		s.bookShield = Math.random() < BOOK_BLOCK_CHANCE;
		s.bookSaid = false;
		// DIO surrounds you with knives that fly once time moves again.
		var h = head();
		var options = ['left', 'right', 'top', 'bottom'].sort(function () { return Math.random() - 0.5; });
		var count = Math.max(2, Math.min(4, s.knifeCount));
		var sp = s.cfg.knifeSpeed;
		var dist = 5;
		for (var i = 0; i < options.length && count > 0; i++) {
			var o = options[i], k;
			if (o === 'left') k = { x: Math.max(-1, h.x - dist), y: h.y, dx: sp, dy: 0 };
			else if (o === 'right') k = { x: Math.min(COLS, h.x + dist), y: h.y, dx: -sp, dy: 0 };
			else if (o === 'top') k = { x: h.x, y: Math.max(-1, h.y - dist), dx: 0, dy: sp };
			else k = { x: h.x, y: Math.min(ROWS, h.y + dist), dx: 0, dy: -sp };
			if (inBoard(k.x, k.y) && onSnake(k.x, k.y) >= 0) continue;
			k.zaWarudo = true;
			s.knives.push(k);
			count -= 1;
		}
		s.shake = 6;
	}

	// ---------------------------------------------------------- Star Finger
	// A star appears on the board now and then. Run over it and Star Platinum's
	// finger shoots across the board to strike DIO wherever he is: a normal hit
	// plus a bonus second.

	function spawnStar() {
		var c = freeCell(3);
		s.starTimer = s.cfg.starEvery * (0.8 + Math.random() * 0.4);
		if (same(c, s.dio) || (s.power && same(c, s.power))) return;
		s.star = { x: c.x, y: c.y, ttl: 8000, max: 8000 };
		sfx('spawn');
	}

	function starFinger() {
		s.star = null;
		s.starTimer = s.cfg.starEvery * (0.8 + Math.random() * 0.4);
		var h = head();
		s.finger = {
			x1: h.x * CELL + CELL / 2, y1: h.y * CELL + CELL / 2,
			x2: s.dio.x * CELL + CELL / 2, y2: s.dio.y * CELL + CELL / 2,
			life: 500, max: 500
		};
		sfx('finger');
		floatText(s.finger.x1, s.finger.y1 - 18, 'STAR POWER!', '#ffe14d', 18, 900);
		s.invuln = STAR_INVULN_MS;
		s.timeLeft += FINGER_TIME_BONUS;
		floatText(s.finger.x2, s.finger.y2 - 30, '+1s', '#4dff88', 18, 900);
		hitDio();
		if (s.mode === 'playing' && Math.random() < 0.6) setTaunt(pick(TAUNTS.finger));
	}

	// ---------------------------------------------------------- Road Roller
	// Three times a fight, at random moments, DIO drops a Road Roller. Most of the board is marked red for
	// three seconds; only a two-column lane is safe. Only your time stop or star power protects you.

	function startRoller() {
		s.rollerCool = ROLLER_MIN_GAP_MS;
		var safe = rand(COLS - ROLLER_SAFE_LANES + 1);
		s.roller = { phase: 'warn', t: ROLLER_WARN_MS, max: ROLLER_WARN_MS, safe: safe, beat: 4, cracks: [] };
		setTaunt(pick(TAUNTS.roller));
		sfx('rumble');
		s.shake = 6;
	}

	function rollerZone(x) {
		return x < s.roller.safe || x >= s.roller.safe + ROLLER_SAFE_LANES;
	}

	function updateRoller(dt) {
		var r = s.roller;
		r.t -= dt;
		if (r.phase === 'warn') {
			var beat = Math.ceil(r.t / 1000);
			if (beat < r.beat && beat > 0) { r.beat = beat; sfx('warn'); }
			if (r.t <= 0) { r.phase = 'drop'; r.t = ROLLER_DROP_MS; r.max = ROLLER_DROP_MS; }
		} else if (r.phase === 'drop') {
			if (r.t <= 0) {
				r.phase = 'crash';
				r.t = ROLLER_CRASH_MS;
				r.max = ROLLER_CRASH_MS;
				rollerImpact();
			}
		} else if (r.t <= 0) {
			s.roller = null;
		}
	}

	function rollerImpact() {
		var r = s.roller;
		sfx('crush');
		s.shake = 18;
		s.flash = { color: 'rgba(255,255,255,0.5)', life: 180, max: 180 };
		for (var c = 0; c < 26; c++) { // cracks in the crushed ground
			var x = rand(COLS), y = rand(ROWS);
			if (!rollerZone(x)) continue;
			r.cracks.push({ x: x * CELL + rand(CELL), y: y * CELL + rand(CELL), a: Math.random() * Math.PI * 2, len: 10 + rand(26) });
		}
		if (s.power && rollerZone(s.power.x)) s.power = null;
		if (s.star && rollerZone(s.star.x)) s.star = null;

		var hit = -1;
		for (var i = 0; i < s.snake.length; i++) {
			if (rollerZone(s.snake[i].x)) { hit = i; break; }
		}
		var h = head();
		var hx = h.x * CELL + CELL / 2, hy = h.y * CELL;
		if (hit >= 0 && s.invuln > 0) {
			burst(h.x, h.y, '#ffe14d', 24);
			floatText(hx, hy, 'INVINCIBLE!', '#ffe14d', 20, 1100);
			hit = -2; // shrugged off
		} else if (hit >= 0 && s.playerStop > 0) {
			burst(h.x, h.y, '#c77dff', 24);
			floatText(hx, hy, 'Time is stopped. It can\'t touch you!', '#e0c8ff', 16, 1300);
			hit = -2; // your own stopped time: completely immune
		}
		if (hit === 0) {
			s.timeLeft -= s.cfg.rollerPenalty * 1000;
			breakCombo();
			var keep = Math.max(2, Math.floor(s.snake.length / 2));
			s.snake.length = keep;
			s.grow = 0;
			s.grace = 600;
			burst(h.x, h.y, '#ffd400', 30);
			floatText(hx, hy, 'CRUSHED! -' + s.cfg.rollerPenalty + 's', '#ff5050', 22, 1300);
			setTaunt(pick(TAUNTS.rollerHit));
		} else if (hit > 0) {
			var lost = s.snake.length - hit;
			s.snake.length = Math.max(hit, 2);
			s.grow = 0;
			breakCombo();
			floatText(hx, hy, 'Tail crushed! -' + lost, '#ff9f40', 18, 1100);
			setTaunt(pick(TAUNTS.rollerHit));
		} else if (hit === -1) {
			s.score += 50;
			sfx('dodged');
			floatText(hx, hy, 'DODGED!', '#4dff88', 20, 1200);
			if (s.timeLeft <= 60000) { // clutch dodge in the final minute
				s.timeLeft += ROLLER_LATE_DODGE_BONUS;
				floatText(W / 2, H / 2, '+20 SECONDS!', '#4dff88', 30, 1600);
			}
			setTaunt(pick(TAUNTS.rollerMiss));
		}
	}

	// ------------------------------------------------------------ power-up

	function spawnPower() {
		var c = freeCell(3);
		if (same(c, s.dio)) return;
		s.power = { x: c.x, y: c.y, ttl: 7000, max: 7000 };
		s.powerTimer = s.cfg.powerEvery * (0.8 + Math.random() * 0.4);
		sfx('spawn');
	}

	function pickupPower() {
		var p = s.power;
		s.power = null;
		s.playerStop = s.cfg.playerStopMs;
		s.powerTimer = s.cfg.powerEvery * (0.8 + Math.random() * 0.4);
		sfx('timestop');
		burst(p.x, p.y, '#ffd400', 20);
		if (s.dioStop) {
			s.dioStop = null;
			floatText(W / 2, H / 2 + 30, 'DIO\'s time stop is cancelled!', '#ffd400', 16, 1200);
		}
		floatText(W / 2, H / 2, 'TIME STOP!', '#c77dff', 30, 900);
		setTaunt(pick(TAUNTS.playerStop));
	}

	// ------------------------------------------------------------- effects

	function burst(cx, cy, color, n) {
		var x = cx * CELL + CELL / 2, y = cy * CELL + CELL / 2;
		for (var i = 0; i < n; i++) {
			var a = Math.random() * Math.PI * 2;
			var v = 40 + Math.random() * 160;
			s.particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 400 + Math.random() * 300, max: 700, color: color });
		}
	}

	function floatText(x, y, text, color, size, life) {
		s.floaters.push({ x: x, y: y, text: text, color: color, size: size, life: life, max: life });
	}

	function updateEffects(dt) {
		if (s.mode === 'paused') return;
		var sec = dt / 1000;
		var i;
		for (i = s.particles.length - 1; i >= 0; i--) {
			var p = s.particles[i];
			p.x += p.vx * sec;
			p.y += p.vy * sec;
			p.vx *= 0.94;
			p.vy *= 0.94;
			p.life -= dt;
			if (p.life <= 0) s.particles.splice(i, 1);
		}
		for (i = s.floaters.length - 1; i >= 0; i--) {
			var f = s.floaters[i];
			f.y -= 30 * sec;
			f.life -= dt;
			if (f.life <= 0) s.floaters.splice(i, 1);
		}
		for (i = s.afterimages.length - 1; i >= 0; i--) {
			s.afterimages[i].life -= dt;
			if (s.afterimages[i].life <= 0) s.afterimages.splice(i, 1);
		}
		if (s.flash) {
			s.flash.life -= dt;
			if (s.flash.life <= 0) s.flash = null;
		}
		for (i = s.impacts.length - 1; i >= 0; i--) {
			s.impacts[i].life -= dt;
			if (s.impacts[i].life <= 0) s.impacts.splice(i, 1);
		}
		if (s.finger) { s.finger.life -= dt; if (s.finger.life <= 0) s.finger = null; }
		if (s.speech) { s.speech.life -= dt; if (s.speech.life <= 0) s.speech = null; }
		if (s.ghostDelay > 0) s.ghostDelay -= dt;
		else if (s.dioHpGhost > s.dioHp) s.dioHpGhost = Math.max(s.dioHp, s.dioHpGhost - dt * s.dioMaxHp * 0.0008);
		s.shake = Math.max(0, s.shake - dt * 0.03);
	}

	// -------------------------------------------------------------- render

	function roundRect(x, y, w, h, r) {
		ctx.beginPath();
		ctx.moveTo(x + r, y);
		ctx.arcTo(x + w, y, x + w, y + h, r);
		ctx.arcTo(x + w, y + h, x, y + h, r);
		ctx.arcTo(x, y + h, x, y, r);
		ctx.arcTo(x, y, x + w, y, r);
		ctx.closePath();
	}

	function render(now) {
		if (s.mode === 'intro') { drawIntro(now); return; }
		if (s.mode === 'ending') { drawEnding(now); return; }
		if (s.mode === 'defeatAnim') { drawDefeatGag(now); return; }
		ctx.save();
		ctx.clearRect(0, 0, W, H);
		if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);

		ctx.fillStyle = '#0d0d1a';
		ctx.fillRect(-20, -20, W + 40, H + 40);
		ctx.strokeStyle = 'rgba(255,255,255,0.045)';
		ctx.lineWidth = 1;
		ctx.beginPath();
		for (var g = 1; g < COLS; g++) {
			ctx.moveTo(g * CELL + 0.5, 0); ctx.lineTo(g * CELL + 0.5, H);
			ctx.moveTo(0, g * CELL + 0.5); ctx.lineTo(W, g * CELL + 0.5);
		}
		ctx.stroke();

		if (s.mode === 'title') drawSnake(now);
		else if (s.mode !== 'menu') {
			drawWarnings(now);
			drawPower(now);
			drawStar(now);
			drawAfterimages();
			drawDio(now);
			drawRollerZone(now);
			drawSnake(now);
			drawRoller();
			drawKnives();
		}
		drawParticles();
		drawFinger();
		drawImpacts();
		ctx.restore();

		drawTimeStopOverlays(now);
		drawRollerText(now);
		drawSpeech();
		drawFloaters();
		if (s.flash) {
			ctx.globalAlpha = s.flash.life / s.flash.max;
			ctx.fillStyle = s.flash.color;
			ctx.fillRect(0, 0, W, H);
			ctx.globalAlpha = 1;
		}
		if (s.mode === 'countdown') drawCountdown();
	}

	function drawWarnings(now) {
		for (var i = 0; i < s.warnings.length; i++) {
			var w = s.warnings[i];
			var blink = 0.5 + 0.5 * Math.sin(now / 60);
			ctx.fillStyle = 'rgba(255,40,40,' + (0.1 + 0.15 * blink) + ')';
			if (w.lane === 'row') ctx.fillRect(0, w.idx * CELL, W, CELL);
			else ctx.fillRect(w.idx * CELL, 0, CELL, H);
			ctx.fillStyle = '#ff4040';
			ctx.font = 'bold 16px sans-serif';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			var x, y;
			if (w.from === 'left') { x = 8; y = w.idx * CELL + CELL / 2; }
			else if (w.from === 'right') { x = W - 8; y = w.idx * CELL + CELL / 2; }
			else if (w.from === 'top') { x = w.idx * CELL + CELL / 2; y = 9; }
			else { x = w.idx * CELL + CELL / 2; y = H - 9; }
			ctx.fillText('!', x, y);
		}
	}

	function drawPower(now) {
		if (!s.power) return;
		var p = s.power;
		if (p.ttl < 2000 && Math.floor(now / 120) % 2 === 0) return;
		var cx = p.x * CELL + CELL / 2, cy = p.y * CELL + CELL / 2;
		var r = 8 + Math.sin(now / 150) * 1.5;
		ctx.fillStyle = 'rgba(255,212,0,0.25)';
		ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2); ctx.fill();
		ctx.fillStyle = '#ffd400';
		ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
		ctx.strokeStyle = '#3a2a00';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - r + 3);
		ctx.moveTo(cx, cy); ctx.lineTo(cx + r - 4, cy);
		ctx.stroke();
	}

	function drawStar(now) {
		if (!s.star) return;
		var st = s.star;
		if (st.ttl < 2000 && Math.floor(now / 120) % 2 === 0) return;
		var cx = st.x * CELL + CELL / 2, cy = st.y * CELL + CELL / 2;
		var R = 11, rIn = R * 0.48, rot = 0;
		cy += Math.sin(now / 160) * 2; // bob
		ctx.save();
		ctx.shadowColor = '#fff3a0';
		ctx.shadowBlur = 16;
		ctx.beginPath();
		for (var i = 0; i < 10; i++) {
			var rad = i % 2 ? rIn : R, a = rot - Math.PI / 2 + i * Math.PI / 5;
			ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
		}
		ctx.closePath();
		ctx.fillStyle = '#ffd21f';
		ctx.fill();
		ctx.shadowBlur = 0;
		ctx.lineWidth = 2;
		ctx.strokeStyle = '#b86b00';
		ctx.stroke();
		// two little eyes
		ctx.fillStyle = '#1a1a1a';
		ctx.fillRect(cx - 3.5, cy - 3, 2, 5);
		ctx.fillRect(cx + 1.5, cy - 3, 2, 5);
		ctx.restore();
	}

	function drawDioSprite(x, y, alpha) {
		var px = x * CELL, py = y * CELL;
		ctx.globalAlpha = alpha;
		ctx.fillStyle = '#0000ff';
		ctx.fillRect(px - 2, py - 2, CELL + 4, CELL + 4);
		if (dioImg.complete && dioImg.naturalWidth) ctx.drawImage(dioImg, px, py, CELL, CELL);
		ctx.globalAlpha = 1;
	}

	function drawAfterimages() {
		for (var i = 0; i < s.afterimages.length; i++) {
			var a = s.afterimages[i];
			if (a.hit) { // DIO flashes red where you struck him
				var k = a.life / a.max;
				drawDioSprite(a.x, a.y, k);
				ctx.globalAlpha = k * 0.75;
				ctx.fillStyle = Math.floor(a.life / 60) % 2 ? '#ff2020' : '#ffffff';
				ctx.fillRect(a.x * CELL - 2, a.y * CELL - 2, CELL + 4, CELL + 4);
				ctx.globalAlpha = 1;
			} else {
				drawDioSprite(a.x, a.y, 0.5 * a.life / a.max);
			}
		}
	}

	function drawDio(now) {
		var pulse = s.dioStop && s.dioStop.phase === 'warn' ? 1 + 0.15 * Math.sin(now / 40) : 1;
		var cx = s.dio.x * CELL + CELL / 2, cy = s.dio.y * CELL + CELL / 2;
		ctx.save();
		ctx.translate(cx, cy);
		ctx.scale(pulse, pulse);
		ctx.translate(-cx, -cy);
		ctx.shadowColor = '#4da3ff';
		ctx.shadowBlur = 10;
		drawDioSprite(s.dio.x, s.dio.y, 1);
		ctx.restore();
		drawDioHpBar();
	}

	// Small health bar floating over DIO, with the chunk just lost shown in white.
	function drawDioHpBar() {
		var w = 28, hgt = 5;
		var x = s.dio.x * CELL + CELL / 2 - w / 2;
		var y = s.dio.y < 1 ? s.dio.y * CELL + CELL + 4 : s.dio.y * CELL - 9;
		var pct = s.dioHp / s.dioMaxHp, ghost = s.dioHpGhost / s.dioMaxHp;
		ctx.fillStyle = '#000';
		ctx.fillRect(x - 1, y - 1, w + 2, hgt + 2);
		ctx.fillStyle = '#400';
		ctx.fillRect(x, y, w, hgt);
		ctx.fillStyle = '#fff';
		ctx.fillRect(x, y, w * ghost, hgt);
		ctx.fillStyle = pct <= 0.35 ? '#ff3b3b' : pct <= 0.65 ? '#ff8a1f' : '#ffd400';
		ctx.fillRect(x, y, w * pct, hgt);
	}

	// Comic-style "ORA!" impact star, bigger for harder hits.
	function drawImpacts() {
		for (var i = 0; i < s.impacts.length; i++) {
			var im = s.impacts[i];
			var prog = 1 - im.life / im.max;
			var scale = prog < 0.15 ? prog / 0.15 : 1 + (prog - 0.15) * 0.15;
			var alpha = prog < 0.6 ? 1 : 1 - (prog - 0.6) / 0.4;
			var outer = (16 + im.dmg * 4) * scale, inner = outer * 0.6;
			var spikes = 12;
			ctx.save();
			ctx.globalAlpha = alpha;
			ctx.translate(im.x, im.y);
			ctx.rotate(im.dmg * 0.4);
			ctx.beginPath();
			for (var k = 0; k < spikes * 2; k++) {
				var r = k % 2 ? inner : outer;
				var a = (k / (spikes * 2)) * Math.PI * 2;
				ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
			}
			ctx.closePath();
			ctx.fillStyle = im.stop ? '#e0c8ff' : '#ffd400';
			ctx.fill();
			ctx.lineWidth = 2.5;
			ctx.strokeStyle = im.stop ? '#8a2be2' : '#e01010';
			ctx.stroke();
			ctx.rotate(-im.dmg * 0.4);
			var word = im.dmg >= 5 ? 'ORAAAA!' : im.dmg >= 3 ? 'ORA ORA!' : 'ORA!';
			ctx.font = 'bold italic ' + Math.round((11 + im.dmg) * Math.min(scale, 1.1)) + 'px "Trebuchet MS", sans-serif';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.lineWidth = 3;
			ctx.strokeStyle = '#fff';
			ctx.strokeText(word, 0, 1);
			ctx.fillStyle = im.stop ? '#4b0082' : '#b00000';
			ctx.fillText(word, 0, 1);
			ctx.restore();
		}
	}

	// Jotaro: coat-coloured body with gold buttons, his face as the head.
	// In your own time stop the body glows Star Platinum purple.
	function drawSnake(now) {
		if (s.grace > 0 && Math.floor(now / 90) % 2 === 0) return;
		var n = s.snake.length;
		var stopped = s.playerStop > 0;
		var starPower = s.invuln > 0;
		for (var i = n - 1; i >= 1; i--) {
			var seg = s.snake[i];
			var t = n > 1 ? i / (n - 1) : 0;
			var px = seg.x * CELL, py = seg.y * CELL;
			if (starPower) { // rainbow flash
				ctx.fillStyle = 'hsl(' + Math.round((now / 2 + i * 40) % 360) + ', 95%, 58%)';
				ctx.shadowColor = '#fff6a0';
				ctx.shadowBlur = 10;
			} else if (stopped) {
				ctx.fillStyle = 'hsl(275, 85%, ' + Math.round(62 - t * 22) + '%)';
				ctx.shadowColor = '#c77dff';
				ctx.shadowBlur = 8;
			} else {
				ctx.fillStyle = 'hsl(205, 50%, ' + Math.round(40 - t * 14) + '%)';
				ctx.shadowBlur = 0;
			}
			roundRect(px + 2, py + 2, CELL - 4, CELL - 4, 5);
			ctx.fill();
			ctx.shadowBlur = 0;
			ctx.strokeStyle = stopped ? '#e9d5ff' : '#7fb0cf';
			ctx.lineWidth = 1;
			ctx.stroke();
			if (i % 2 === 1) { // gold coat button
				ctx.fillStyle = stopped ? '#fff1a8' : '#d4a017';
				ctx.beginPath();
				ctx.arc(px + CELL / 2, py + CELL / 2, 2.6, 0, Math.PI * 2);
				ctx.fill();
			}
		}
		drawJotaroHead(s.snake[0], stopped);
	}

	function drawJotaroHead(h, stopped) {
		var d = DIRS[s.dir];
		var size = CELL + 10;
		var cx = h.x * CELL + CELL / 2, cy = h.y * CELL + CELL / 2;
		var x = cx - size / 2, y = cy - size / 2;
		// A gold pointer on the side he is moving toward.
		ctx.fillStyle = stopped ? '#c77dff' : '#ffd400';
		ctx.beginPath();
		var tip = size / 2 + 6, base = size / 2 + 1;
		ctx.moveTo(cx + d.x * tip, cy + d.y * tip);
		ctx.lineTo(cx + d.x * base - d.y * 5, cy + d.y * base - d.x * 5);
		ctx.lineTo(cx + d.x * base + d.y * 5, cy + d.y * base + d.x * 5);
		ctx.closePath();
		ctx.fill();

		ctx.save();
		ctx.shadowColor = stopped ? '#c77dff' : '#000';
		ctx.shadowBlur = stopped ? 12 : 4;
		roundRect(x, y, size, size, 7);
		ctx.fillStyle = '#1b2f3d';
		ctx.fill();
		ctx.restore();
		if (jotaroImg.complete && jotaroImg.naturalWidth) {
			ctx.save();
			roundRect(x + 1.5, y + 1.5, size - 3, size - 3, 6);
			ctx.clip();
			ctx.filter = 'brightness(1.2) contrast(1.1) saturate(1.1)';
			ctx.drawImage(jotaroImg, JOTARO_FACE.x, JOTARO_FACE.y, JOTARO_FACE.size, JOTARO_FACE.size, x, y, size, size);
			ctx.filter = 'none';
			ctx.restore();
		} else { // art not loaded: a simple cap-and-eyes face
			ctx.fillStyle = '#0b1720';
			ctx.fillRect(x + 2, y + 2, size - 4, size / 3);
			ctx.fillStyle = '#fff';
			ctx.beginPath();
			ctx.arc(cx - 4, cy + 2, 2.3, 0, Math.PI * 2);
			ctx.arc(cx + 4, cy + 2, 2.3, 0, Math.PI * 2);
			ctx.fill();
		}
		roundRect(x + 0.75, y + 0.75, size - 1.5, size - 1.5, 7);
		ctx.strokeStyle = stopped ? '#c77dff' : '#d4a017';
		ctx.lineWidth = 1.5;
		ctx.stroke();
	}

	function drawRollerZone(now) {
		var r = s.roller;
		if (!r) return;
		var x0 = r.safe * CELL, sw = ROLLER_SAFE_LANES * CELL;
		if (r.phase === 'crash') {
			var k = Math.min(1, r.t / (r.max * 0.5));
			ctx.globalAlpha = k;
			ctx.fillStyle = 'rgba(40,40,46,0.85)';
			ctx.fillRect(0, 0, x0, H);
			ctx.fillRect(x0 + sw, 0, W - x0 - sw, H);
			ctx.strokeStyle = '#000';
			ctx.lineWidth = 2;
			ctx.beginPath();
			for (var i = 0; i < r.cracks.length; i++) {
				var c = r.cracks[i];
				ctx.moveTo(c.x, c.y);
				ctx.lineTo(c.x + Math.cos(c.a) * c.len, c.y + Math.sin(c.a) * c.len);
				ctx.lineTo(c.x + Math.cos(c.a + 0.6) * c.len * 1.4, c.y + Math.sin(c.a + 0.6) * c.len * 1.4);
			}
			ctx.stroke();
			ctx.globalAlpha = 1;
			return;
		}
		var urgency = r.phase === 'drop' ? 1 : 1 - r.t / r.max;
		var blink = 0.5 + 0.5 * Math.sin(now / (120 - urgency * 70));
		ctx.fillStyle = 'rgba(255,30,30,' + (0.16 + 0.2 * blink * (0.5 + urgency)) + ')';
		ctx.fillRect(0, 0, x0, H);
		ctx.fillRect(x0 + sw, 0, W - x0 - sw, H);
		// The safe lane
		ctx.fillStyle = 'rgba(77,255,136,0.12)';
		ctx.fillRect(x0, 0, sw, H);
		ctx.strokeStyle = '#4dff88';
		ctx.lineWidth = 2;
		ctx.setLineDash([6, 6]);
		ctx.strokeRect(x0 + 1, 1, sw - 2, H - 2);
		ctx.setLineDash([]);
		ctx.fillStyle = '#4dff88';
		ctx.font = 'bold 11px sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		for (var y = 3; y < ROWS; y += 6) ctx.fillText('SAFE', x0 + sw / 2, y * CELL);
	}

	// The roller lands in the middle of the bigger red side.
	function rollerCenterX() {
		var r = s.roller;
		var left = r.safe, right = COLS - r.safe - ROLLER_SAFE_LANES;
		return left >= right ? left * CELL / 2 : (r.safe + ROLLER_SAFE_LANES) * CELL + right * CELL / 2;
	}

	function drawRoller() {
		var r = s.roller;
		if (!r || r.phase === 'warn') return;
		var scale, alpha = 1;
		if (r.phase === 'drop') scale = 1 + 1.8 * (r.t / r.max);
		else { scale = 1; alpha = Math.min(1, r.t / (r.max * 0.4)); }
		ctx.save();
		ctx.globalAlpha = alpha;
		ctx.translate(rollerCenterX(), H / 2);
		ctx.scale(scale, scale);
		ctx.rotate(-0.12);
		drawRoadRollerShape();
		ctx.restore();
	}

	function drawRoadRollerShape() {
		ctx.lineWidth = 3;
		ctx.strokeStyle = '#1a1a1a';
		// Body
		ctx.fillStyle = '#f2c200';
		roundRect(-70, -40, 120, 62, 6);
		ctx.fill(); ctx.stroke();
		// Cab
		ctx.fillStyle = '#d9a900';
		roundRect(-58, -78, 62, 42, 5);
		ctx.fill(); ctx.stroke();
		ctx.fillStyle = '#9fd3ff';
		roundRect(-50, -70, 46, 24, 3);
		ctx.fill(); ctx.stroke();
		// Hazard stripe
		ctx.save();
		roundRect(-70, 6, 120, 16, 3);
		ctx.clip();
		for (var i = -80; i < 60; i += 16) {
			ctx.fillStyle = (i / 16) % 2 ? '#1a1a1a' : '#f2c200';
			ctx.beginPath();
			ctx.moveTo(i, 22); ctx.lineTo(i + 8, 6); ctx.lineTo(i + 16, 6); ctx.lineTo(i + 8, 22);
			ctx.fill();
		}
		ctx.restore();
		roundRect(-70, 6, 120, 16, 3);
		ctx.stroke();
		// Front drum
		ctx.fillStyle = '#555';
		roundRect(44, -46, 40, 92, 12);
		ctx.fill(); ctx.stroke();
		ctx.strokeStyle = '#777';
		ctx.lineWidth = 2;
		for (var j = -34; j <= 34; j += 17) { ctx.beginPath(); ctx.moveTo(48, j); ctx.lineTo(80, j); ctx.stroke(); }
		// Back wheel
		ctx.fillStyle = '#222';
		ctx.beginPath(); ctx.arc(-42, 28, 20, 0, Math.PI * 2); ctx.fill();
		ctx.fillStyle = '#888';
		ctx.beginPath(); ctx.arc(-42, 28, 7, 0, Math.PI * 2); ctx.fill();
		// Label
		ctx.fillStyle = '#1a1a1a';
		ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText('ROAD ROLLER', -10, -10);
	}

	function drawRollerText(now) {
		var r = s.roller;
		if (!r || r.phase !== 'warn') return;
		var wobble = Math.sin(now / 60) * 2;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.lineWidth = 5;
		ctx.strokeStyle = '#000';
		ctx.fillStyle = '#ffd400';
		ctx.font = 'bold italic 34px "Trebuchet MS", sans-serif';
		ctx.strokeText('ROAD ROLLER DA!', W / 2, 44 + wobble);
		ctx.fillText('ROAD ROLLER DA!', W / 2, 44 + wobble);
		ctx.font = 'bold 16px sans-serif';
		ctx.lineWidth = 3;
		ctx.strokeText('Get into the green lane!', W / 2, 78);
		ctx.fillStyle = '#4dff88';
		ctx.fillText('Get into the green lane!', W / 2, 78);
		// Countdown under the title, clear of the middle of the board.
		var n = String(Math.max(1, Math.ceil(r.t / 1000)));
		ctx.font = 'bold 44px "Trebuchet MS", sans-serif';
		ctx.lineWidth = 5;
		ctx.strokeText(n, W / 2, 122);
		ctx.fillStyle = '#ff3030';
		ctx.fillText(n, W / 2, 122);
	}

	function drawFinger() {
		var f = s.finger;
		if (!f) return;
		var prog = 1 - f.life / f.max;
		var reach = Math.min(1, prog / 0.25);           // shoots out fast
		var alpha = prog < 0.5 ? 1 : 1 - (prog - 0.5) / 0.5;
		var x = f.x1 + (f.x2 - f.x1) * reach, y = f.y1 + (f.y2 - f.y1) * reach;
		ctx.save();
		ctx.globalAlpha = alpha;
		ctx.lineCap = 'round';
		ctx.shadowColor = '#c77dff';
		ctx.shadowBlur = 14;
		ctx.strokeStyle = '#6a1fd1';
		ctx.lineWidth = 9;
		ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(x, y); ctx.stroke();
		ctx.strokeStyle = '#c77dff';
		ctx.lineWidth = 5;
		ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(x, y); ctx.stroke();
		ctx.shadowBlur = 0;
		ctx.fillStyle = '#e9d5ff'; // fingertip
		ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
		ctx.restore();
	}

	// Jotaro's speech bubble over his head.
	function drawSpeech() {
		var sp = s.speech;
		if (!sp || !s.snake.length) return;
		var h = s.snake[0];
		var alpha = Math.min(1, sp.life / 400);
		ctx.save();
		ctx.globalAlpha = alpha;
		ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
		var w = Math.min(W - 16, ctx.measureText(sp.text).width + 20), hgt = 28;
		var cx = clamp(h.x * CELL + CELL / 2, w / 2 + 8, W - w / 2 - 8);
		var above = h.y > 3;
		var by = above ? h.y * CELL - hgt - 16 : h.y * CELL + CELL + 16;
		ctx.fillStyle = '#fffbea';
		ctx.strokeStyle = '#1b2f3d';
		ctx.lineWidth = 2;
		roundRect(cx - w / 2, by, w, hgt, 8);
		ctx.fill(); ctx.stroke();
		ctx.beginPath(); // tail pointing at Jotaro
		var tx = clamp(h.x * CELL + CELL / 2, cx - w / 2 + 10, cx + w / 2 - 10);
		if (above) { ctx.moveTo(tx - 6, by + hgt); ctx.lineTo(tx, by + hgt + 10); ctx.lineTo(tx + 6, by + hgt); }
		else { ctx.moveTo(tx - 6, by); ctx.lineTo(tx, by - 10); ctx.lineTo(tx + 6, by); }
		ctx.fill(); ctx.stroke();
		ctx.fillStyle = '#1b2f3d';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(sp.text, cx, by + hgt / 2 + 1, w - 12);
		ctx.restore();
	}

	function drawKnives() {
		for (var i = 0; i < s.knives.length; i++) {
			var k = s.knives[i];
			ctx.save();
			ctx.translate(k.x * CELL + CELL / 2, k.y * CELL + CELL / 2);
			ctx.rotate(Math.atan2(k.dy, k.dx));
			ctx.fillStyle = '#e8e8f0';
			ctx.beginPath();
			ctx.moveTo(9, 0);
			ctx.lineTo(-2, -3);
			ctx.lineTo(-2, 3);
			ctx.closePath();
			ctx.fill();
			ctx.fillStyle = '#c9a227';
			ctx.fillRect(-4, -4, 2, 8);
			ctx.fillRect(-9, -1.5, 5, 3);
			ctx.restore();
		}
	}

	function drawParticles() {
		for (var i = 0; i < s.particles.length; i++) {
			var p = s.particles[i];
			ctx.globalAlpha = Math.max(0, p.life / p.max);
			ctx.fillStyle = p.color;
			ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
		}
		ctx.globalAlpha = 1;
	}

	function drawTimeStopOverlays(now) {
		if (s.dioStop) {
			var dx = s.dio.x * CELL + CELL / 2, dy = s.dio.y * CELL + CELL / 2;
			ctx.save();
			ctx.globalCompositeOperation = 'difference';
			ctx.fillStyle = '#fff';
			if (s.dioStop.phase === 'warn') {
				var prog = 1 - s.dioStop.t / s.dioStop.max;
				ctx.beginPath();
				ctx.arc(dx, dy, prog * W * 1.5, 0, Math.PI * 2);
				ctx.fill();
			} else {
				ctx.fillRect(0, 0, W, H);
			}
			ctx.restore();
			ctx.fillStyle = s.dioStop.phase === 'warn' ? '#ffd400' : '#000';
			ctx.strokeStyle = s.dioStop.phase === 'warn' ? '#000' : '#fff';
			ctx.lineWidth = 3;
			ctx.font = 'bold italic 30px "Trebuchet MS", sans-serif';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.strokeText('ZA WARUDO!', W / 2, 40);
			ctx.fillText('ZA WARUDO!', W / 2, 40);
			if (s.dioStop.phase === 'freeze') {
				ctx.font = 'bold 16px sans-serif';
				ctx.strokeText('You are frozen ' + (s.dioStop.t / 1000).toFixed(1) + 's', W / 2, 72);
				ctx.fillText('You are frozen ' + (s.dioStop.t / 1000).toFixed(1) + 's', W / 2, 72);
				if (s.bookShield) drawBookTell(now);
			}
		}
		if (s.playerStop > 0) {
			var grad = ctx.createRadialGradient(W / 2, H / 2, W * 0.2, W / 2, H / 2, W * 0.75);
			grad.addColorStop(0, 'rgba(90,40,200,0.12)');
			grad.addColorStop(1, 'rgba(90,40,200,0.45)');
			ctx.fillStyle = grad;
			ctx.fillRect(0, 0, W, H);
			ctx.fillStyle = '#e0c8ff';
			ctx.font = 'bold 16px sans-serif';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillText('TIME STOP ' + (s.playerStop / 1000).toFixed(1) + 's', W / 2, H - 18);
		}
		drawBoardMeters();
	}

	// When Jotaro's book will save him, show it: a book tucked under his coat on
	// the snake's head, and a line saying why the knives won't land.
	function drawBookTell(now) {
		var h = head();
		var bx = h.x * CELL + CELL / 2 + 8, by = h.y * CELL + CELL - 2 + Math.sin(now / 120) * 1.5;
		ctx.save();
		ctx.translate(bx, by);
		ctx.rotate(-0.25);
		ctx.shadowColor = '#fff3c4';
		ctx.shadowBlur = 10;
		ctx.fillStyle = '#7a1f1f'; // cover
		ctx.fillRect(-7, -9, 14, 18);
		ctx.shadowBlur = 0;
		ctx.fillStyle = '#f5e6c8'; // pages
		ctx.fillRect(4, -8, 2.5, 16);
		ctx.strokeStyle = '#ffd400';
		ctx.lineWidth = 1;
		ctx.strokeRect(-7, -9, 14, 18);
		ctx.restore();
		ctx.font = 'bold 14px sans-serif';
		ctx.lineWidth = 4;
		ctx.strokeStyle = '#000';
		ctx.fillStyle = '#f5e6c8';
		ctx.strokeText('...but Jotaro has a book under his coat!', W / 2, 98);
		ctx.fillText('...but Jotaro has a book under his coat!', W / 2, 98);
	}

	// Combo and star-power meters along the bottom of the board, stacked above
	// the TIME STOP label when that is showing.
	function drawBoardMeters() {
		if (s.mode !== 'playing' && s.mode !== 'paused') return;
		var y = s.playerStop > 0 ? H - 44 : H - 18;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		if (s.invuln > 0) {
			ctx.fillStyle = 'hsl(' + Math.round((performance.now() / 3) % 360) + ', 95%, 65%)';
			ctx.font = 'bold 16px sans-serif';
			ctx.fillText('★ INVINCIBLE ' + (s.invuln / 1000).toFixed(1) + 's', W / 2, y);
			y -= 26;
		}
		if (s.comboT > 0 && s.combo > 1) {
			var k = s.comboT / COMBO_MS, bw = 120;
			ctx.fillStyle = 'rgba(0,0,0,0.45)';
			roundRect(W / 2 - bw / 2 - 8, y - 16, bw + 16, 30, 7);
			ctx.fill();
			ctx.fillStyle = '#ffb347';
			ctx.font = 'bold 14px sans-serif';
			ctx.fillText('COMBO x' + s.combo + '  +' + Math.min(COMBO_MAX_BONUS, s.combo - 1) + ' dmg', W / 2, y - 4);
			ctx.fillStyle = 'rgba(255,255,255,0.15)';
			ctx.fillRect(W / 2 - bw / 2, y + 7, bw, 4);
			ctx.fillStyle = k < 0.3 ? '#ff5050' : '#ffd400';
			ctx.fillRect(W / 2 - bw / 2, y + 7, bw * k, 4);
		}
	}

	function drawFloaters() {
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		for (var i = 0; i < s.floaters.length; i++) {
			var f = s.floaters[i];
			ctx.globalAlpha = Math.min(1, f.life / (f.max * 0.4));
			ctx.font = 'bold ' + f.size + 'px "Trebuchet MS", sans-serif';
			ctx.lineWidth = 3;
			ctx.strokeStyle = '#000';
			ctx.strokeText(f.text, f.x, f.y);
			ctx.fillStyle = f.color;
			ctx.fillText(f.text, f.x, f.y);
		}
		ctx.globalAlpha = 1;
	}

	function drawCountdown() {
		ctx.fillStyle = 'rgba(0,0,0,0.45)';
		ctx.fillRect(0, 0, W, H);
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillStyle = '#fff';
		ctx.font = 'bold 22px "Trebuchet MS", sans-serif';
		ctx.fillText('Defeat DIO in ' + formatTime(FIGHT_MS), W / 2, H / 2 - 50);
		ctx.fillStyle = '#ffd400';
		ctx.font = 'bold 64px "Trebuchet MS", sans-serif';
		ctx.fillText(String(Math.max(1, Math.ceil(s.countdown / 700))), W / 2, H / 2 + 10);
	}

	// ----------------------------------------------------------------- HUD

	var hudCache = {};
	function setText(el, key, value) {
		if (hudCache[key] === value) return;
		hudCache[key] = value;
		el.textContent = value;
	}

	function setTaunt(text) { els.taunt.textContent = text; }

	function formatTime(ms) {
		var secs = Math.ceil(Math.max(0, ms) / 1000);
		var m = Math.floor(secs / 60), sec = secs % 60;
		return m + ':' + (sec < 10 ? '0' : '') + sec;
	}

	function popBanner() {
		els.roundBanner.classList.remove('pop');
		void els.roundBanner.offsetWidth;
		els.roundBanner.classList.add('pop');
	}

	function portraitHit() {
		var p = els.portrait;
		p.classList.remove('hit');
		void p.offsetWidth; // restart the animation
		p.classList.add('hit');
	}

	function updateBanner(inFight) {
		var label, sub, cls = 'round-banner';
		if (s.mode === 'intro') {
			label = 'STAND PROUD';
			sub = 'Click, tap or press Space to skip';
		} else if (s.mode === 'ending') {
			label = 'DIO defeated!';
			sub = 'Click, tap or press Space to skip';
			cls += ' won';
		} else if (s.mode === 'defeatAnim') {
			label = 'Time\'s up!';
			sub = 'Click, tap or press Space to skip';
		} else if (s.mode === 'title') {
			label = 'Snake\'s Bizarre Adventure';
			sub = 'Press START';
		} else if (!inFight) {
			label = 'Choose a mode';
			sub = '';
		} else if (s.mode === 'victory') {
			label = 'DIO defeated!';
			sub = formatTime(s.timeLeft) + ' to spare on ' + s.cfg.label;
			cls += ' won';
		} else if (s.mode === 'defeat') {
			label = 'Time\'s up!';
			sub = 'DIO survived with ' + s.dioHp + ' HP';
		} else {
			label = formatTime(s.timeLeft);
			var finalMinute = s.stage === STAGES;
			if (finalMinute) cls += ' final';
			sub = s.mode === 'paused' ? 'Paused' :
				s.mode === 'countdown' ? 'Get ready\u2026' :
				s.roller && s.roller.phase === 'warn' ? 'ROAD ROLLER incoming!' :
				finalMinute ? (s.timeLeft <= STAGE_MS ? 'Final minute \u2014 DIO is furious!' : 'DIO is furious!') : s.cfg.label + ' mode';
		}
		var key = label + '|' + sub + '|' + cls;
		if (hudCache.banner === key) return;
		hudCache.banner = key;
		els.bannerLabel.textContent = label;
		els.bannerSub.textContent = sub;
		els.bannerClock.hidden = !inFight;
		var popping = els.roundBanner.classList.contains('pop');
		els.roundBanner.className = cls + (popping ? ' pop' : '');
	}

	// Banner clock: a second hand that ticks once per second, a ring that empties
	// as the round runs down, and colours for urgent time and both time stops.
	var CLOCK_RING = 2 * Math.PI * 17;
	function updateClock(inFight) {
		if (!inFight) return;
		var total = FIGHT_MS;
		var left = Math.max(0, Math.min(total, s.timeLeft));
		var secsLeft = Math.ceil(left / 1000);
		var elapsed = Math.floor((total - left) / 1000);
		var state = s.playerStop > 0 ? 'you' : (s.dioStop && s.dioStop.phase === 'freeze') ? 'dio' :
			(s.roller && s.roller.phase === 'warn') ? 'urgent' :
			(secsLeft <= 10 && s.mode === 'playing') ? 'urgent' : '';
		var label = state === 'you' ? 'time stopped' :
			state === 'dio' ? 'ZA WARUDO' : s.roller && s.roller.phase === 'warn' ? 'ROAD ROLLER' : 'left';
		var key = elapsed + '|' + state + '|' + label + '|' + Math.round(left / 250);
		if (hudCache.clock === key) return;
		var prev = hudCache.clockElapsed;
		hudCache.clock = key;
		hudCache.clockElapsed = elapsed;
		els.clockHand.setAttribute('transform', 'rotate(' + (elapsed % 60) * 6 + ' 20 20)');
		els.clockRing.style.strokeDashoffset = String(CLOCK_RING * (1 - left / total));
		els.clockText.textContent = label;
		els.bannerClock.className = 'banner-clock' + (state ? ' clock-' + state : '');
		if (s.mode === 'playing' && prev !== undefined && elapsed > prev && secsLeft <= 10 && secsLeft > 0) {
			sfx(elapsed % 2 ? 'tick' : 'tock');
		}
	}

	function updateComboMeter(inFight) {
		var live = s.comboT > 0 && s.combo > 0;
		var key = inFight + '|' + (live ? s.combo : 0) + '|' + s.bestCombo;
		els.comboFill.style.width = live ? (100 * s.comboT / COMBO_MS).toFixed(1) + '%' : '0';
		if (hudCache.combo === key) return;
		hudCache.combo = key;
		els.comboMeter.hidden = !inFight;
		els.comboCount.textContent = live ? 'x' + s.combo + (s.combo > 1 ? '  (+' + Math.min(COMBO_MAX_BONUS, s.combo - 1) + ' dmg)' : '') : '\u2013';
		els.comboBest.textContent = 'x' + s.bestCombo;
		els.comboMeter.classList.toggle('hot', live && s.combo > 1);
	}

	function updateHud() {
		var inFight = s.mode !== 'menu' && s.mode !== 'intro' && s.mode !== 'title';
		updateComboMeter(inFight);
		var pct = inFight ? s.dioHp / s.dioMaxHp : 1;
		var w = Math.round(pct * 100) + '%';
		if (hudCache.hpw !== w) { hudCache.hpw = w; els.hpFill.style.width = w; els.miniHpFill.style.width = w; }
		var gw = (inFight ? Math.round(s.dioHpGhost / s.dioMaxHp * 1000) / 10 : 100) + '%';
		if (hudCache.hpg !== gw) { hudCache.hpg = gw; els.hpGhost.style.width = gw; els.miniHpGhost.style.width = gw; }
		var cls = 'hp-fill' + (pct <= 0.35 ? ' low' : pct <= 0.65 ? ' mid' : '');
		if (hudCache.hpc !== cls) { hudCache.hpc = cls; els.hpFill.className = cls; els.miniHpFill.className = cls; }
		els.portrait.classList.toggle('low', inFight && pct <= 0.35);
		setText(els.hpText, 'hp', inFight ? s.dioHp + ' / ' + s.dioMaxHp + ' HP' : 'Full health');
		setText(els.round, 'round', inFight ? String(s.hits) : '–');
		updateBanner(inFight);
		updateClock(inFight);
		var secs = inFight ? Math.ceil(Math.max(0, s.timeLeft) / 1000) : 0;
		setText(els.timer, 'timer', inFight ? formatTime(s.timeLeft) : '–');
		els.timer.classList.toggle('urgent', inFight && secs <= 10);
		setText(els.miniTimer, 'mtimer', inFight ? formatTime(s.timeLeft) : '–');
		els.miniTimer.classList.toggle('urgent', inFight && secs <= 10);
		setText(els.score, 'score', String(s.score));
		var diff = inFight ? s.diff : selectedDiff;
		setText(els.hiscore, 'hi', String(hiscores[diff]));
		setText(els.difficulty, 'diff', DIFFICULTIES[diff].label);
		setText(els.power, 'pow', inFight && s.snake.length ? hitPower() + ' dmg' : '–');

		var status = '';
		if (s.playerStop > 0) status += '<span class="tag you">Your time stop</span>';
		if (s.dioStop) status += '<span class="tag dio">ZA WARUDO</span>';
		if (s.roller && s.roller.phase === 'warn') status += '<span class="tag dio">ROAD ROLLER</span>';
		if (hudCache.status !== status) { hudCache.status = status; els.status.innerHTML = status; }

		var border = s.dioStop && s.dioStop.phase === 'freeze' ? '#ffd400' : s.playerStop > 0 ? '#8a2be2' : s.borderColor;
		if (hudCache.border !== border) { hudCache.border = border; canvas.style.borderColor = border; }
	}

	// -------------------------------------------------------------- overlay

	function showOverlay(html) {
		overlay.innerHTML = html;
		overlay.hidden = false;
		var first = overlay.querySelector('[data-focus]') || overlay.querySelector('.btn.primary');
		if (first && !matchMedia('(hover: none)').matches) first.focus({ preventScroll: true });
	}

	function hideOverlay() {
		overlay.classList.remove('title-screen');
		overlay.hidden = true;
		overlay.innerHTML = '';
	}

	// ---------------------------------------------------------------- intro
	// An optional, rough stick-figure homage to the Stardust Crusaders opening,
	// drawn on the board while STAND PROUD plays. Click, tap, Space or Esc skips.

	var INTRO_SONG = 'Stardust Crusaders';
	var INTRO_ROUTE = [ // Japan to Egypt, in board pixels
		{ x: 342, y: 138, name: 'Tokyo' }, { x: 303, y: 176, name: 'Hong Kong' },
		{ x: 290, y: 222, name: 'Singapore' }, { x: 252, y: 178, name: 'Calcutta' },
		{ x: 228, y: 160, name: 'Pakistan' }, { x: 196, y: 186, name: 'Red Sea' },
		{ x: 180, y: 162, name: 'Cairo' }
	];
	var INTRO_LAND = [ // very rough continents
		[[40, 70], [120, 60], [150, 110], [110, 150], [95, 190], [70, 160], [40, 120]],
		[[100, 205], [135, 210], [140, 260], [120, 330], [100, 300], [92, 240]],
		[[160, 80], [250, 60], [350, 70], [370, 120], [335, 150], [310, 190], [290, 200], [260, 190], [240, 175], [215, 170], [195, 150], [165, 140], [158, 110]],
		[[160, 150], [200, 150], [215, 185], [205, 240], [190, 290], [170, 300], [150, 250], [145, 190]],
		[[300, 270], [350, 262], [370, 300], [330, 320], [300, 305]]
	];

	// ------------------------------------------------------------- ending
	// Winning plays a short ending on the board: the gold spirit's clock shatters,
	// the snake and its purple spirit finish the fight, DIO falls, then the road
	// roller rewinds and the snake turns back into the stick figure from the intro.
	var ENDING_MS = 22000;
	var DEFEAT_GAG_MS = 3200;
	var ENDING_SOUNDS = [[300, 'tick'], [900, 'tock'], [1500, 'tick'], [2000, 'zawarudo'], [2100, 'resume'],
		[4200, 'stage'], [6600, 'hit'], [7000, 'hit'], [7400, 'bighit'], [7800, 'hit'], [8200, 'bighit'], [8800, 'bighit'],
		[9600, 'crush'], [12000, 'rumble'], [14800, 'finger'], [15600, 'dodged'], [17000, 'spawn'], [19600, 'win']];

	function endingSounds(from, to) {
		for (var i = 0; i < ENDING_SOUNDS.length; i++) {
			if (ENDING_SOUNDS[i][0] > from && ENDING_SOUNDS[i][0] <= to) sfx(ENDING_SOUNDS[i][1]);
		}
	}

	// Developer mode: play the ending or the defeat gag at any time, without beating the game.
	function devPreview(kind, diff) {
		newFight(diff || selectedDiff);
		s.endT = 0;
		if (kind === 'defeat') {
			s.mode = 'defeatAnim';
			s.endInfo = { isNew: false, line: pick(TAUNTS.lose), dev: true };
		} else {
			s.dioHp = 0;
			s.mode = 'ending';
			s.endInfo = { next: nextDifficulty(s.diff), bonus: 0, isNew: false, hits: 30, best: 4, dev: true };
		}
		hideOverlay();
	}

	function loadDevPref() {
		try { return localStorage.getItem('phansaSnakeDev') === 'on'; } catch (e) { return false; }
	}

	function setDevMode(on) {
		els.devToggle.checked = on;
		els.devPanel.hidden = !on;
		try { localStorage.setItem('phansaSnakeDev', on ? 'on' : 'off'); } catch (e) { /* storage blocked */ }
	}

	function replayEnding() {
		if (s.mode !== 'victory') return;
		s.mode = 'ending';
		s.endT = 0;
		hideOverlay();
	}

	// The plain stick figure from the intro's squash scene. o: { arms: 'up'|'side'|'thumb'|'pat',
	// rise: 0..1 (pops upright), wiggle: 0..1 (a leg still wiggles like a tail), wide: wide eyes, crown }.
	function humanFigure(x, y, k, lt, o) {
		o = o || {};
		var rise = o.rise === undefined ? 1 : o.rise;
		ctx.save();
		ctx.translate(x, y);
		ctx.scale(k, k * Math.max(0.05, rise));
		var body = o.jotaro ? '#1d2b5c' : '#e9e4ff';
		ctx.strokeStyle = body;
		ctx.fillStyle = body;
		ctx.lineWidth = 5;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.beginPath();
		ctx.moveTo(0, -40); ctx.lineTo(-12, 0); // left leg
		if (o.wiggle) { // right leg, wiggling like the tail it used to be
			ctx.moveTo(0, -40);
			for (var w = 1; w <= 6; w++) ctx.lineTo(12 * w / 6 + Math.sin(lt / 45 + w) * 5 * o.wiggle, -40 + 40 * w / 6);
		} else {
			ctx.moveTo(0, -40); ctx.lineTo(12, 0);
		}
		ctx.moveTo(0, -40); ctx.lineTo(0, -82); // body
		var arms = o.arms || 'side';
		if (arms === 'up') {
			ctx.moveTo(0, -72); ctx.lineTo(-22, -100); ctx.moveTo(0, -72); ctx.lineTo(22, -100);
		} else if (arms === 'thumb') { // one arm up in a thumbs-up, one at his side
			ctx.moveTo(0, -72); ctx.lineTo(18, -86); ctx.lineTo(22, -104);
			ctx.moveTo(0, -72); ctx.lineTo(-16, -50);
		} else if (arms === 'pat') { // patting himself down to check he's real
			var pat = Math.sin(lt / 90) * 6;
			ctx.moveTo(0, -72); ctx.lineTo(-14, -62 + pat); ctx.lineTo(-2, -58 + pat);
			ctx.moveTo(0, -72); ctx.lineTo(14, -56 - pat); ctx.lineTo(2, -50 - pat);
		} else {
			ctx.moveTo(0, -72); ctx.lineTo(-16, -50); ctx.moveTo(0, -72); ctx.lineTo(16, -50);
		}
		ctx.stroke();
		if (arms === 'thumb') { // the thumb
			ctx.lineWidth = 4;
			ctx.beginPath(); ctx.moveTo(22, -104); ctx.lineTo(28, -110); ctx.stroke();
		}
		if (o.jotaro) { // the intro's Jotaro figure: his face icon and cap
			ctx.restore();
			var fk = k * Math.max(0.05, rise), fy = y - 98 * fk, fr = 16 * k;
			if (rise > 0.6) {
				introFace(jotaroImg, JOTARO_FACE, x, fy, fr);
				ctx.fillStyle = '#16213f';
				ctx.fillRect(x - fr, fy - fr - 2 * k, fr * 2, 7 * k);
				ctx.fillRect(x, fy - fr + 3 * k, fr + 6 * k, 3 * k);
			}
			if (o.crown) {
				ctx.save();
				ctx.translate(x, fy - fr - 6 * k - (1 - o.crown) * 120);
				ctx.scale(k, k);
				ctx.fillStyle = '#ffd400';
				ctx.strokeStyle = '#a87900';
				ctx.lineWidth = 1.5;
				ctx.beginPath();
				ctx.moveTo(-11, 4); ctx.lineTo(-11, -8); ctx.lineTo(-5, -2); ctx.lineTo(0, -12);
				ctx.lineTo(5, -2); ctx.lineTo(11, -8); ctx.lineTo(11, 4); ctx.closePath();
				ctx.fill(); ctx.stroke();
				ctx.restore();
			}
			return;
		}
		ctx.beginPath(); ctx.arc(0, -98, 15, 0, Math.PI * 2); ctx.fill();
		ctx.fillStyle = '#1a0f2b';
		var er = o.wide ? 3.4 : 2.4;
		ctx.beginPath(); ctx.arc(-5, -100, er, 0, Math.PI * 2); ctx.arc(5, -100, er, 0, Math.PI * 2); ctx.fill();
		if (o.wide) { ctx.beginPath(); ctx.arc(0, -91, 3, 0, Math.PI * 2); ctx.fill(); }
		else { ctx.lineWidth = 2; ctx.strokeStyle = '#1a0f2b'; ctx.beginPath(); ctx.arc(0, -95, 5, 0.2, Math.PI - 0.2); ctx.stroke(); }
		if (o.crown) { // Hard mode: a small gold crown
			var cy = -113 - (1 - o.crown) * 120;
			ctx.fillStyle = '#ffd400';
			ctx.strokeStyle = '#a87900';
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.moveTo(-11, cy + 8); ctx.lineTo(-11, cy - 4); ctx.lineTo(-5, cy + 2); ctx.lineTo(0, cy - 8);
			ctx.lineTo(5, cy + 2); ctx.lineTo(11, cy - 4); ctx.lineTo(11, cy + 8); ctx.closePath();
			ctx.fill(); ctx.stroke();
		}
		ctx.restore();
	}

	// A plain snake (like the one at the end of the intro) through a list of points, head last.
	function plainSnake(pts, lt, alpha, icon) {
		ctx.save();
		ctx.globalAlpha = alpha === undefined ? 1 : alpha;
		for (var i = 0; i < pts.length; i++) {
			var head = i === pts.length - 1;
			ctx.fillStyle = head ? '#4f8fbf' : 'hsl(205, 50%, ' + (30 + i * 2) + '%)';
			roundRect(pts[i].x - 8, pts[i].y - 8, 16, 16, 5);
			ctx.fill();
			if (head && icon) { // the in-game head: Jotaro's face icon in a gold-rimmed tile
				var hs = 24, hx = pts[i].x - hs / 2, hy = pts[i].y - hs / 2;
				roundRect(hx, hy, hs, hs, 6);
				ctx.fillStyle = '#1b2f3d';
				ctx.fill();
				if (jotaroImg.complete && jotaroImg.naturalWidth) {
					ctx.save();
					roundRect(hx + 1.5, hy + 1.5, hs - 3, hs - 3, 5);
					ctx.clip();
					ctx.drawImage(jotaroImg, JOTARO_FACE.x, JOTARO_FACE.y, JOTARO_FACE.size, JOTARO_FACE.size, hx, hy, hs, hs);
					ctx.restore();
				}
				roundRect(hx + 0.75, hy + 0.75, hs - 1.5, hs - 1.5, 6);
				ctx.strokeStyle = '#d4a017';
				ctx.lineWidth = 1.5;
				ctx.stroke();
			} else if (head) {
				ctx.fillStyle = '#fff';
				ctx.fillRect(pts[i].x + 1, pts[i].y - 4, 3, 3); ctx.fillRect(pts[i].x + 1, pts[i].y + 1, 3, 3);
				if (Math.floor(lt / 200) % 2) { ctx.fillStyle = '#ff4d6d'; ctx.fillRect(pts[i].x + 8, pts[i].y - 1, 7, 2); }
			} else if (i % 2) {
				ctx.fillStyle = '#d4a017';
				ctx.beginPath(); ctx.arc(pts[i].x, pts[i].y, 2.6, 0, Math.PI * 2); ctx.fill();
			}
		}
		ctx.restore();
	}

	function snakeLine(x0, y, n, lt, gap) {
		var pts = [];
		for (var i = 0; i < n; i++) pts.push({ x: x0 + i * (gap || 18), y: y + Math.sin(lt / 110 - i * 0.9) * 4 });
		return pts;
	}

	function snakeCoil(cx, cy, n, lt, grow) {
		var pts = [];
		for (var i = 0; i < n; i++) {
			var f = i / (n - 1), a = f * Math.PI * 3.2 + lt / 600, r = (46 - f * 34) * grow;
			pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.55 - f * 30 * grow });
		}
		return pts;
	}

	function endingSky(dawn) { // night purple, lightening to dawn
		var g = ctx.createLinearGradient(0, 0, 0, H);
		g.addColorStop(0, dawn > 0 ? 'rgb(' + Math.round(30 + 225 * dawn) + ',' + Math.round(14 + 140 * dawn) + ',' + Math.round(50 + 40 * dawn) + ')' : '#1e0e32');
		g.addColorStop(1, dawn > 0 ? 'rgb(' + Math.round(42 + 213 * dawn) + ',' + Math.round(30 + 190 * dawn) + ',' + Math.round(70 + 90 * dawn) + ')' : '#2a1d44');
		ctx.fillStyle = g;
		ctx.fillRect(-20, -20, W + 40, H + 40);
	}

	function drawEnding(now) {
		var t = s.endT, info = s.endInfo || { hits: 0, best: 0 };
		var GY = 320;
		ctx.save();
		ctx.clearRect(0, 0, W, H);
		if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);

		if (t < 4000) { // 1-2: time cracks, then the clock shatters
			endingSky(0);
			var grey = t < 2000;
			if (grey) ctx.filter = 'grayscale(1) brightness(1.1)';
			var stagger = t > 2000 ? Math.sin(t / 40) * 6 * (1 - (t - 2000) / 2000) : 0;
			spiritGhost(290 + stagger, GY, 1.5, 'world', grey ? 0 : t, 0);
			ctx.filter = 'none';
			var cx = 290 + stagger, cy = GY - 66 * 1.5;
			if (grey) { // cracks spread from the clock on its chest
				ctx.strokeStyle = '#fff';
				ctx.lineWidth = 2;
				var reach = ease(t / 1800) * 40;
				for (var c = 0; c < 6; c++) {
					var a = c * 1.05 + 0.3;
					ctx.beginPath(); ctx.moveTo(cx, cy);
					ctx.lineTo(cx + Math.cos(a) * reach * 0.5 + 4, cy + Math.sin(a) * reach * 0.5 - 3);
					ctx.lineTo(cx + Math.cos(a) * reach, cy + Math.sin(a) * reach);
					ctx.stroke();
				}
				ctx.fillStyle = 'rgba(40,30,60,0.35)';
				ctx.fillRect(-20, -20, W + 40, H + 40);
				introText('Time... is running out.', W / 2, 60, 22, '#fff', { shadow: '#000', italic: true, alpha: t / 500 });
			} else { // gold shards burst out as color floods back in a purple wave
				var d = t - 2000;
				ctx.fillStyle = 'rgba(155,92,255,' + Math.max(0, 0.45 - d / 3000) + ')';
				ctx.beginPath(); ctx.arc(cx, cy, ease(d / 900) * 520, 0, Math.PI * 2); ctx.fill();
				for (var sh = 0; sh < 18; sh++) {
					var sa = sh * 0.35 + 0.2, sd = ease(d / 1200) * (60 + (sh * 37) % 120);
					ctx.save();
					ctx.translate(cx + Math.cos(sa) * sd, cy + Math.sin(sa) * sd + (d / 1000) * (d / 1000) * 60);
					ctx.rotate(d / 120 + sh);
					ctx.fillStyle = sh % 3 ? '#ffd400' : '#fff3c0';
					ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 3); ctx.lineTo(-4, 3); ctx.closePath(); ctx.fill();
					ctx.restore();
				}
				if (d < 900) introText('CRACK!', cx, cy - 70, 34, '#ffd400', { shadow: '#5a0000', italic: true });
			}
		} else if (t < 9500) { // 3-4: the snake rises, then the final rush
			endingSky(0);
			introSpeedLines(t, 'rgba(255,255,255,' + (t > 6500 ? 0.14 : 0.05) + ')');
			var rising = ease((t - 4000) / 1600);
			var rush = t > 6500;
			spiritGhost(290 + (rush ? Math.sin(t / 30) * 4 : 0), GY, 1.4, 'world', t, 0, { alpha: rush ? 0.85 - (t - 6500) / 6000 : 0.85 });
			spiritGhost(128, GY - (1 - rising) * 60, 1.45, 'star', t, rush ? Math.sin(t / 25) * 14 : 0, { alpha: rising });
			plainSnake(snakeCoil(70, GY - 10, 12, t, 0.6 + rising * 0.4), t, 1, true);
			if (rush) { // the fists blur across the gap
				var dd = t - 6500;
				for (var fi = 0; fi < 14; fi++) {
					var ph = (dd / 90 + fi * 0.37) % 1, fy = 190 + ((fi * 37) % 100);
					ctx.fillStyle = '#b07bff';
					ctx.beginPath(); ctx.arc(170 + ph * 80, fy, 9, 0, Math.PI * 2); ctx.fill();
				}
				var shown = Math.min(info.hits, Math.round(info.hits * ease(dd / 2600)));
				introText(shown + ' HITS!', W / 2, 60, 34, '#c77dff', { shadow: '#2a0050', italic: true, scale: 1 + (Math.floor(dd / 90) % 2) * 0.05 });
				s.shake = 3;
			} else {
				introText('Your snake rises...', W / 2, 60, 24, '#e2d4ff', { shadow: '#2a0050', italic: true, alpha: (t - 4300) / 500 });
			}
		} else if (t < 12000) { // 5: DIO falls
			var d5 = t - 9500;
			endingSky(0);
			spiritGhost(290, GY + d5 / 20, 1.4, 'world', t, 0, { alpha: Math.max(0, 0.6 - d5 / 1800) });
			plainSnake(snakeLine(40, GY - 8, 8, t), t, 1, true);
			var px = W / 2, py = 170, pr = 52;
			if (d5 < 900) { // the portrait, cracking
				introFace(dioImg, null, px, py, pr);
				ctx.strokeStyle = '#fff';
				ctx.lineWidth = 2.5;
				ctx.beginPath();
				ctx.moveTo(px - 10, py - pr); ctx.lineTo(px + 4, py - 16); ctx.lineTo(px - 8, py + 10); ctx.lineTo(px + 6, py + pr);
				ctx.moveTo(px - pr, py + 6); ctx.lineTo(px - 8, py + 10); ctx.lineTo(px + pr, py - 4);
				ctx.stroke();
			} else { // ...then it falls apart in four pieces
				var fall = (d5 - 900) / 1000;
				for (var q = 0; q < 4; q++) {
					var qx = q % 2 ? 1 : -1, qy = q < 2 ? -1 : 1;
					ctx.save();
					ctx.globalAlpha = Math.max(0, 1 - fall * 0.7);
					ctx.translate(px + qx * fall * 50, py + qy * 6 + fall * fall * 160);
					ctx.rotate(qx * fall * 0.9);
					ctx.beginPath(); ctx.rect(qx > 0 ? 0 : -pr - 2, qy > 0 ? 0 : -pr - 2, pr + 2, pr + 2); ctx.clip();
					introFace(dioImg, null, 0, 0, pr);
					ctx.restore();
				}
			}
			introText('DIO falls!', W / 2, 64, 34, '#ffd400', { shadow: '#5a0000', italic: true, alpha: d5 / 400 });
		} else if (t < 17000) { // 6-7: the road roller rewinds, and the snake turns back
			endingSky(0);
			ctx.fillStyle = '#2c1d44';
			ctx.fillRect(-20, GY, W + 40, H);
			if (t < 14000) {
				var d6 = t - 12000, rx = W + 130 - (d6 / 2000) * (W + 260); // reverses across, drum trailing
				plainSnake(snakeLine(150, GY - 12, 7, t), t, 1, true);
				ctx.save();
				ctx.translate(rx, GY - 70);
				ctx.scale(0.8, 0.8);
				drawRoadRollerShape();
				ctx.restore();
				introText('Wait... rewind that.', W / 2, 70, 24, '#fff', { shadow: '#5a2a8a', italic: true });
				introText('◀◀', W / 2, 110, 30, '#ffd400', { alpha: Math.floor(d6 / 250) % 2 ? 1 : 0.4 });
			} else {
				var d7 = t - 14000, fx = 120;
				var slide = ease(d7 / 800); // the segments slide together toward where he'll stand
				if (d7 < 1100) {
					var pts = snakeLine(150, GY - 12, 7, t);
					for (var pi = 0; pi < pts.length; pi++) pts[pi].x = pts[pi].x + (fx - pts[pi].x) * slide;
					plainSnake(pts, t, 1 - Math.max(0, (d7 - 800) / 300), true);
				}
				if (d7 > 200) { // the intro's arrow, pointing back the other way
					ctx.strokeStyle = '#ffd400'; ctx.fillStyle = '#ffd400'; ctx.lineWidth = 6;
					ctx.beginPath(); ctx.moveTo(300, GY - 20); ctx.lineTo(214, GY - 20); ctx.stroke();
					ctx.beginPath(); ctx.moveTo(200, GY - 20); ctx.lineTo(214, GY - 31); ctx.lineTo(214, GY - 9); ctx.closePath(); ctx.fill();
				}
				if (d7 > 800) {
					var up = ease((d7 - 800) / 600);
					var wig = d7 < 2300 ? Math.max(0, 1 - (d7 - 1400) / 900) : 0;
					humanFigure(fx, GY, 1.1, t, { jotaro: true, rise: up, arms: d7 > 1800 ? 'pat' : (d7 > 1400 ? 'up' : 'side'), wide: d7 > 1400, wiggle: d7 > 1400 ? wig : 0,
						crown: s.diff === 'hard' && d7 > 2200 ? ease((d7 - 2200) / 500) : 0 });
					if (d7 > 800 && d7 < 1200) introText('POP!', fx + 50, GY - 140, 30, '#ffd400', { shadow: '#8a0000', italic: true });
				}
				if (d7 > 1600) introText('Hands! Legs! No more tail!', W / 2, 60, 20, '#fff', { shadow: '#5a2a8a', italic: true, alpha: (d7 - 1600) / 400 });
			}
		} else { // 8-9: sunrise over the pyramids, then VICTORY
			var d8 = t - 17000, dawn = ease(d8 / 2200);
			endingSky(dawn);
			ctx.fillStyle = 'rgba(255,230,140,' + dawn + ')'; // the sun coming up
			ctx.beginPath(); ctx.arc(300, 250 - dawn * 70, 34, 0, Math.PI * 2); ctx.fill();
			ctx.fillStyle = dawn > 0.5 ? '#7a4a2a' : '#3a2440'; // pyramids
			[[230, 70, 90], [320, 50, 64], [380, 34, 44]].forEach(function (pp) {
				ctx.beginPath(); ctx.moveTo(pp[0] - pp[1], 300); ctx.lineTo(pp[0], 300 - pp[2]); ctx.lineTo(pp[0] + pp[1], 300); ctx.closePath(); ctx.fill();
			});
			ctx.fillStyle = dawn > 0.5 ? '#d9a45a' : '#4a3150'; // the dune he stands on
			ctx.beginPath(); ctx.ellipse(120, 360, 200, 70, 0, Math.PI, 0); ctx.fill();
			ctx.fillRect(-20, 358, W + 40, 60);
			spiritGhost(150, 300, 1.25, 'star', t, 0, { alpha: Math.max(0, 0.7 - d8 / 2500) });
			for (var sp = 0; sp < 10; sp++) { // the spirit fading into sparkles
				var sy = 290 - ((sp * 47 + d8 / 6) % 200), sx = 120 + Math.sin(sp * 2.1 + d8 / 400) * 50;
				ctx.fillStyle = 'rgba(255,255,255,' + (0.8 * Math.max(0, 1 - d8 / 4000)) + ')';
				ctx.beginPath(); ctx.arc(sx, sy, 2 + (sp % 3), 0, Math.PI * 2); ctx.fill();
			}
			humanFigure(110, 296, 1.0, t, { jotaro: true, arms: 'thumb', crown: s.diff === 'hard' ? 1 : 0 });
			if (t >= 19500) {
				var d9 = t - 19500;
				introText('VICTORY!', W / 2, 90, 52, '#ffd400', { shadow: '#8a2be2', italic: true, scale: 1 + Math.max(0, 0.8 - d9 / 250) });
				if (d9 > 500) introText('...and he\'s human again.', W / 2, 136, 18, '#3a1a5a', { stroke: '#fff3d6', italic: true, alpha: (d9 - 500) / 400 });
			}
		}
		introText('click / Space / Esc to skip', W - 8, 12, 10, 'rgba(255,255,255,0.6)', { align: 'right', stroke: 'rgba(0,0,0,0.6)' });
		ctx.restore();
	}

	// Losing: the snake slumps and sighs. Still a snake.
	function drawDefeatGag(now) {
		var t = s.endT, GY = 260;
		ctx.save();
		ctx.clearRect(0, 0, W, H);
		ctx.fillStyle = '#14101e';
		ctx.fillRect(0, 0, W, H);
		ctx.fillStyle = '#211a30';
		ctx.fillRect(0, GY + 12, W, H);
		var droop = ease((t - 700) / 900);
		var pts = [];
		for (var i = 0; i < 6; i++) {
			var head = i === 5;
			pts.push({ x: 150 + i * 18, y: GY + (head ? droop * 10 : 0) + Math.sin(t / 400 - i) * (1 - droop) * 3 });
		}
		plainSnake(pts, 1);
		if (t > 900 && t < 2400) { // the sigh
			var puff = (t - 900) / 1500;
			ctx.fillStyle = 'rgba(220,220,240,' + (0.6 * (1 - puff)) + ')';
			ctx.beginPath(); ctx.arc(262 + puff * 30, GY - 6 - puff * 24, 6 + puff * 10, 0, Math.PI * 2); ctx.fill();
			introText('*sigh*', 280 + puff * 20, GY - 40 - puff * 16, 16, '#bbb', { italic: true, alpha: 1 - puff });
		}
		if (t > 1500) introText('...still a snake.', W / 2, 150, 26, '#d8d0ff', { shadow: '#000', italic: true, alpha: (t - 1500) / 500 });
		introText('click / Space / Esc to skip', W - 8, 12, 10, 'rgba(255,255,255,0.6)', { align: 'right', stroke: 'rgba(0,0,0,0.6)' });
		ctx.restore();
	}

	function startIntro() {
		s = freshState();
		s.mode = 'intro';
		s.introT = 0;
		hideOverlay();
		hudCache = {};
		setTaunt('Behold... the legend of the Joestar bloodline.');
		playIntroSong();
	}

	function endIntro() {
		if (s.mode !== 'intro') return;
		if (!els.musicToggle.checked) { stopMusic(); setMusicStatus(''); }
		showMenu();
	}

	// STAND PROUD from the top, even if music is switched off (off again after).
	function playIntroSong() {
		introSongTries = 0;
		if (els.musicToggle.checked) els.musicStyle.value = INTRO_SONG;
		failedSongs[INTRO_SONG] = false;
		var widget = musicWidget();
		if (widget && musicReady && currentSong === INTRO_SONG) {
			widget.seekTo(0);
			widget.play();
			nudgeIntroSong();
			return;
		}
		// Not playing it yet: use the waiting player if it is ready, otherwise
		// start a fresh one, which plays as soon as it has loaded.
		loadSong(INTRO_SONG, '', takePreload());
	}

	// Players sometimes ignore the first play(): check shortly after and ask again.
	function nudgeIntroSong() {
		[1500, 4000].forEach(function (ms) {
			setTimeout(function () {
				var widget = musicWidget();
				if (!widget || !musicReady || currentSong !== INTRO_SONG || s.mode !== 'intro') return;
				widget.isPaused(function (paused) {
					if (paused && currentSong === INTRO_SONG && s.mode === 'intro') widget.play();
				});
			}, ms);
		});
	}

	// Avdol's spirit: an original fire rooster made of flame. Faces left, wings
	// beating, flame comb and a long curling tail, an ember heart glowing in
	// its chest, and a spiral of fire spinning round it.
	function fireBird(x, y, k, lt, alpha) {
		if (alpha <= 0) return;
		var flap = Math.sin(lt / 110);
		var flick = function (i) { return Math.sin(lt / 60 + i * 1.7) * 3; };
		ctx.save();
		ctx.globalAlpha = alpha;
		ctx.translate(x, y + Math.sin(lt / 260) * 4);
		ctx.scale(k, k);
		var flame = function (bx, by, len, ang, w, inner) { // one tapered tongue of fire
			ctx.save();
			ctx.translate(bx, by);
			ctx.rotate(ang);
			var g = ctx.createLinearGradient(0, 0, len, 0);
			g.addColorStop(0, inner || '#fff2a8'); g.addColorStop(0.45, '#ff9a1f'); g.addColorStop(1, 'rgba(220,40,0,0)');
			ctx.fillStyle = g;
			ctx.beginPath();
			ctx.moveTo(0, -w);
			ctx.quadraticCurveTo(len * 0.5, -w * 1.1, len, 0);
			ctx.quadraticCurveTo(len * 0.5, w * 1.1, 0, w);
			ctx.closePath();
			ctx.fill();
			ctx.restore();
		};
		// The hurricane: a spiral of flames turning round the bird.
		for (var s2 = 0; s2 < 14; s2++) {
			var a = lt / 300 + s2 * 0.9, r = 70 + (s2 % 4) * 9;
			flame(Math.cos(a) * r, Math.sin(a) * r * 0.55 + 10, 22 + (s2 % 3) * 6, a + Math.PI / 2, 5);
		}
		// Tail: long plumes curling up and back to the right.
		for (var t2 = 0; t2 < 5; t2++) flame(16, 8, 58 + t2 * 6 + flick(t2), -0.9 + t2 * 0.32 + Math.sin(lt / 200 + t2) * 0.08, 7);
		// Wings, both sides of the body, beating.
		[-1, 1].forEach(function (side) { // spread wide, feathers fanning down from the top edge
			for (var f = 0; f < 6; f++) {
				var up = -Math.PI / 2 + side * (0.95 + f * 0.17) - side * flap * 0.3;
				flame(side * 8, -4, 60 - f * 5 + flick(f + 3), up, 8 - f * 0.7);
			}
		});
		// Body: a fat egg of fire with a flickering outline.
		var bg = ctx.createRadialGradient(-4, -2, 4, 0, 4, 30);
		bg.addColorStop(0, '#fff6c0'); bg.addColorStop(0.4, '#ffb02e'); bg.addColorStop(1, '#d8360f');
		ctx.fillStyle = bg;
		ctx.beginPath();
		for (var e = 0; e <= 24; e++) {
			var ea = e / 24 * Math.PI * 2, er = 22 + (e % 2 ? 3 + flick(e) * 0.6 : 0);
			var ex = Math.cos(ea) * er, ey = Math.sin(ea) * er * 1.2 + 6;
			if (e === 0) ctx.moveTo(ex, ey); else ctx.lineTo(ex, ey);
		}
		ctx.closePath();
		ctx.fill();
		// Ember heart in the chest, pulsing.
		var pulse = 1 + Math.sin(lt / 120) * 0.15;
		ctx.fillStyle = '#ffffff';
		ctx.shadowColor = '#ffde59'; ctx.shadowBlur = 12;
		ctx.beginPath();
		ctx.moveTo(-6, 6 - 4 * pulse);
		ctx.bezierCurveTo(-6 - 6 * pulse, 6 - 10 * pulse, -6 - 10 * pulse, 6 + 2, -6, 6 + 8 * pulse);
		ctx.bezierCurveTo(-6 + 10 * pulse, 6 + 2, -6 + 6 * pulse, 6 - 10 * pulse, -6, 6 - 4 * pulse);
		ctx.fill();
		ctx.shadowBlur = 0;
		// Talons: two short legs that fade into fire.
		ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 3; ctx.lineCap = 'round';
		ctx.beginPath();
		ctx.moveTo(-8, 30); ctx.lineTo(-10, 44); ctx.lineTo(-16, 48); ctx.moveTo(-10, 44); ctx.lineTo(-6, 49);
		ctx.moveTo(4, 30); ctx.lineTo(4, 44); ctx.lineTo(-2, 48); ctx.moveTo(4, 44); ctx.lineTo(8, 49);
		ctx.stroke();
		// Neck and head, facing left.
		ctx.fillStyle = '#ff9a1f';
		ctx.beginPath(); ctx.ellipse(-14, -22, 9, 14, -0.4, 0, Math.PI * 2); ctx.fill();
		var hg = ctx.createRadialGradient(-22, -38, 2, -20, -36, 14);
		hg.addColorStop(0, '#fff2a8'); hg.addColorStop(1, '#f0581a');
		ctx.fillStyle = hg;
		ctx.beginPath(); ctx.arc(-20, -36, 12, 0, Math.PI * 2); ctx.fill();
		// Comb: three tall flames on the crown.
		for (var c = 0; c < 3; c++) flame(-24 + c * 6, -46, 16 + c * 3 + flick(c + 7), -Math.PI / 2 + 0.25 - c * 0.12, 4, '#ff4a1a');
		// Wattle under the beak.
		ctx.fillStyle = '#e0241a';
		ctx.beginPath(); ctx.ellipse(-29, -27, 3, 6, 0.2, 0, Math.PI * 2); ctx.fill();
		// Beak, open in a cry.
		ctx.fillStyle = '#ffd400';
		ctx.beginPath(); ctx.moveTo(-30, -40); ctx.lineTo(-46, -37); ctx.lineTo(-31, -35); ctx.closePath(); ctx.fill();
		ctx.beginPath(); ctx.moveTo(-30, -34); ctx.lineTo(-42, -30); ctx.lineTo(-30, -31); ctx.closePath(); ctx.fill();
		// Eye: white-hot with a dark slit.
		ctx.fillStyle = '#fff';
		ctx.shadowColor = '#fff'; ctx.shadowBlur = 8;
		ctx.beginPath(); ctx.ellipse(-23, -39, 3.5, 2.6, 0, 0, Math.PI * 2); ctx.fill();
		ctx.shadowBlur = 0;
		ctx.fillStyle = '#3a0a00';
		ctx.fillRect(-24, -41, 1.6, 4);
		ctx.restore();
	}

	function introText(text, x, y, size, color, opts) {
		opts = opts || {};
		ctx.save();
		ctx.translate(x, y);
		if (opts.rot) ctx.rotate(opts.rot);
		if (opts.scale) ctx.scale(opts.scale, opts.scale);
		ctx.globalAlpha = opts.alpha === undefined ? 1 : Math.max(0, Math.min(1, opts.alpha));
		ctx.font = (opts.italic ? 'italic ' : '') + '900 ' + size + 'px "Trebuchet MS", Impact, sans-serif';
		ctx.textAlign = opts.align || 'center';
		ctx.textBaseline = 'middle';
		ctx.lineJoin = 'round';
		ctx.lineWidth = Math.max(3, size / 7);
		ctx.strokeStyle = opts.stroke || '#000';
		ctx.strokeText(text, 0, 0);
		if (opts.shadow) { ctx.fillStyle = opts.shadow; ctx.fillText(text, 3, 3); }
		ctx.fillStyle = color;
		ctx.fillText(text, 0, 0);
		ctx.restore();
	}

	function introFace(img, crop, x, y, r) {
		ctx.save();
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fillStyle = '#ddd';
		ctx.fill();
		ctx.clip();
		if (img.complete && img.naturalWidth) {
			if (crop) ctx.drawImage(img, crop.x, crop.y, crop.size, crop.size, x - r, y - r, r * 2, r * 2);
			else ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
		}
		ctx.restore();
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.lineWidth = 2.5;
		ctx.strokeStyle = '#111';
		ctx.stroke();
	}

	// A stick figure standing on (x, y). who: 'jotaro' | 'dio' | 'star' | 'world'.
	function stickFigure(x, y, k, who, walk, punch) {
		var col = { jotaro: '#1d2b5c', dio: '#d4a017', star: '#9b5cff', world: '#f2c94c', kakyoin: '#1f6b45', avdol: '#8e2b20', polnareff: '#2c3e50', holhorse: '#7a5230', chariot: '#c9d1d9' }[who];
		ctx.save();
		ctx.translate(x, y);
		ctx.scale(k, k);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.strokeStyle = col;
		ctx.lineWidth = 5;
		var sw = Math.sin(walk || 0) * 0.6;
		ctx.beginPath(); // legs
		var lx = walk ? Math.sin(sw) * 22 : 12; // standing still: legs apart
		ctx.moveTo(0, -40); ctx.lineTo(lx, 0);
		ctx.moveTo(0, -40); ctx.lineTo(-lx, 0);
		ctx.moveTo(0, -40); ctx.lineTo(0, -82); // body
		ctx.stroke();
		ctx.lineWidth = 5;
		ctx.beginPath(); // arms
		if (punch) {
			ctx.moveTo(0, -72); ctx.lineTo(30, -74 + punch);
			ctx.moveTo(0, -72); ctx.lineTo(28, -66 - punch);
		} else {
			ctx.moveTo(0, -72); ctx.lineTo(-16, -50 - sw * 8);
			ctx.moveTo(0, -72); ctx.lineTo(16, -50 + sw * 8);
		}
		ctx.stroke();
		ctx.restore();
		var hx = x, hy = y - 98 * k, hr = 17 * k;
		if (who === 'jotaro') {
			introFace(jotaroImg, JOTARO_FACE, hx, hy, hr);
			ctx.fillStyle = '#16213f'; // cap
			ctx.fillRect(hx - hr, hy - hr - 2 * k, hr * 2, 7 * k);
			ctx.fillRect(hx, hy - hr + 3 * k, hr + 6 * k, 3 * k);
		} else if (who === 'dio') {
			introFace(dioImg, null, hx, hy, hr);
		} else if (who === 'kakyoin' || who === 'avdol' || who === 'polnareff' || who === 'holhorse') {
			crewHead(hx, hy, k * 0.85, who);
		} else {
			ctx.beginPath();
			ctx.arc(hx, hy, hr, 0, Math.PI * 2);
			ctx.fillStyle = col;
			ctx.fill();
			ctx.fillStyle = '#fff'; // eyes
			ctx.fillRect(hx - 7 * k, hy - 3 * k, 5 * k, 3 * k);
			ctx.fillRect(hx + 2 * k, hy - 3 * k, 5 * k, 3 * k);
		}
	}

	// Guardian spirits: two original, see-through, glowing figures that mirror each other.
	// 'star' is night: purple, a flame mane, white eyes, a gold star on its chest, sparkles.
	// 'world' is day and time: gold, a turning crown of sun rays, red eyes, a ticking clock on its chest, orbiting gears.
	// (x, y) is where its feet are. punch: 0 = arms at rest, otherwise both fists jab toward the foe.
	// opts.alpha fades the whole spirit in.
	function spiritGhost(x, y, k, who, lt, punch, opts) {
		opts = opts || {};
		var fadeIn = opts.alpha === undefined ? 1 : opts.alpha;
		var night = who === 'star';
		var face = night ? 1 : -1; // the purple spirit faces right, the gold one left
		var bob = Math.sin(lt / 260) * 4;
		ctx.save();
		ctx.translate(x, y + bob);
		ctx.scale(k, k);
		drawSpiritBody(night, face, lt, punch, (0.14) * fadeIn, -face * 7, 2); // a faint trailing echo
		drawSpiritBody(night, face, lt, punch, (0.78 + Math.sin(lt / 90) * 0.06) * fadeIn, 0, 0);
		ctx.restore();
	}

	function drawSpiritBody(night, face, lt, punch, alpha, ox, oy) {
		var main = night ? '#8f5cff' : '#f2c230';
		var light = night ? '#e2d4ff' : '#fff3c0';
		var deep = night ? '#4b1fa8' : '#a86a00';
		var glow = night ? '#b58cff' : '#ffd94a';
		ctx.save();
		ctx.translate(ox, oy);
		ctx.globalAlpha = alpha;
		ctx.shadowColor = glow;
		ctx.shadowBlur = 16;
		var hy = -100; // head centre

		// Behind the head: a flame mane (night) or a turning crown of sun rays (day).
		if (night) {
			for (var f = 0; f < 7; f++) {
				var fx = -14 + f * 4.7, h = 26 + Math.sin(lt / 70 + f * 1.7) * 8 + (f === 3 ? 10 : 0);
				var lean = -face * (6 + Math.sin(lt / 110 + f) * 4);
				var fg = ctx.createLinearGradient(0, hy - 6, 0, hy - 14 - h);
				fg.addColorStop(0, main);
				fg.addColorStop(1, 'rgba(226,212,255,0)');
				ctx.fillStyle = fg;
				ctx.beginPath();
				ctx.moveTo(fx - 6, hy - 6);
				ctx.quadraticCurveTo(fx + lean * 0.4, hy - 14 - h * 0.5, fx + lean, hy - 14 - h);
				ctx.quadraticCurveTo(fx + 2 + lean * 0.3, hy - 14 - h * 0.4, fx + 6, hy - 6);
				ctx.fill();
			}
		} else {
			ctx.save();
			ctx.translate(0, hy);
			ctx.rotate(lt / 900);
			ctx.fillStyle = main;
			for (var r = 0; r < 12; r++) {
				ctx.rotate(Math.PI / 6);
				var len = r % 2 ? 26 : 34;
				ctx.beginPath(); ctx.moveTo(-4, -15); ctx.lineTo(0, -len); ctx.lineTo(4, -15); ctx.fill();
			}
			ctx.restore();
		}

		// Legs: tapered, fading into wisps.
		var lg = ctx.createLinearGradient(0, -46, 0, 0);
		lg.addColorStop(0, main);
		lg.addColorStop(1, night ? 'rgba(143,92,255,0)' : 'rgba(242,194,48,0)');
		ctx.fillStyle = lg;
		for (var side = -1; side <= 1; side += 2) {
			ctx.beginPath();
			ctx.moveTo(side * 3, -46); ctx.lineTo(side * 13, -46);
			ctx.lineTo(side * 16, -2); ctx.lineTo(side * 9, -2);
			ctx.closePath();
			ctx.fill();
		}

		// Torso: broad shoulders narrowing to the waist.
		var tg = ctx.createLinearGradient(0, -84, 0, -42);
		tg.addColorStop(0, light);
		tg.addColorStop(1, main);
		ctx.fillStyle = tg;
		ctx.beginPath();
		ctx.moveTo(-26, -82); ctx.quadraticCurveTo(0, -90, 26, -82);
		ctx.lineTo(13, -44); ctx.lineTo(-13, -44);
		ctx.closePath();
		ctx.fill();
		ctx.fillStyle = main; // neck
		ctx.fillRect(-5, -88, 10, 8);

		// Arms: thick, with big fists. At rest they hang at its sides; in a fight both jab forward.
		ctx.strokeStyle = main;
		ctx.lineWidth = 9;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		var fists;
		if (punch) {
			fists = [[face * 50, -80 + punch * 0.7, face * 20, -84], [face * 46, -64 - punch * 0.7, face * 18, -70]];
		} else {
			fists = [[-30, -50, -27, -70], [30, -50, 27, -70]];
		}
		for (var a = 0; a < 2; a++) {
			var sx = a ? 22 * (punch ? face * 0.4 : 1) : -22 * (punch ? -face * 0.4 : 1);
			if (!punch) sx = a ? 24 : -24;
			ctx.beginPath();
			ctx.moveTo(sx, -80);
			ctx.lineTo(fists[a][2], fists[a][3]);
			ctx.lineTo(fists[a][0], fists[a][1]);
			ctx.stroke();
			ctx.fillStyle = light;
			ctx.beginPath(); ctx.arc(fists[a][0], fists[a][1], 7.5, 0, Math.PI * 2); ctx.fill();
		}

		// Head.
		var hg = ctx.createRadialGradient(-4, hy - 5, 2, 0, hy, 17);
		hg.addColorStop(0, light);
		hg.addColorStop(1, main);
		ctx.fillStyle = hg;
		ctx.beginPath(); ctx.arc(0, hy, 16, 0, Math.PI * 2); ctx.fill();

		// Eyes: calm white glow (night) or narrow red slits (day).
		ctx.shadowBlur = 10;
		if (night) {
			ctx.shadowColor = '#fff';
			ctx.fillStyle = '#ffffff';
			ctx.beginPath(); ctx.ellipse(face * 5 - 4, hy - 1, 3.2, 2.4, 0, 0, Math.PI * 2); ctx.ellipse(face * 5 + 5, hy - 1, 3.2, 2.4, 0, 0, Math.PI * 2); ctx.fill();
		} else {
			ctx.shadowColor = '#ff2a2a';
			ctx.fillStyle = '#ff3b3b';
			for (var ey = 0; ey < 2; ey++) {
				var ex = face * 5 + (ey ? 5 : -4);
				ctx.beginPath(); ctx.moveTo(ex - 4, hy - 3); ctx.lineTo(ex + 4, hy - 1); ctx.lineTo(ex - 4, hy + 1); ctx.closePath(); ctx.fill();
			}
		}

		// Chest emblem: a gold star (night) or a dark clock with ticking hands (day).
		var cx = 0, cy = -66;
		if (night) {
			ctx.shadowColor = '#ffd400';
			ctx.shadowBlur = 14;
			ctx.fillStyle = '#ffd400';
			ctx.beginPath();
			for (var sp = 0; sp < 10; sp++) {
				var ang = -Math.PI / 2 + sp * Math.PI / 5, rad = sp % 2 ? 4 : 10;
				ctx.lineTo(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad);
			}
			ctx.closePath();
			ctx.fill();
		} else {
			ctx.shadowBlur = 6;
			ctx.shadowColor = deep;
			ctx.fillStyle = '#2a0f3d';
			ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();
			ctx.strokeStyle = '#ffd400';
			ctx.lineWidth = 1.6;
			ctx.stroke();
			for (var tk = 0; tk < 12; tk++) {
				var ta = tk * Math.PI / 6;
				ctx.beginPath();
				ctx.moveTo(cx + Math.cos(ta) * 7.5, cy + Math.sin(ta) * 7.5);
				ctx.lineTo(cx + Math.cos(ta) * 9, cy + Math.sin(ta) * 9);
				ctx.stroke();
			}
			var mh = lt / 160, hh = lt / 1900; // the hands tick round
			ctx.lineWidth = 1.8;
			ctx.beginPath();
			ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(mh) * 7, cy - Math.cos(mh) * 7);
			ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(hh) * 4.5, cy - Math.cos(hh) * 4.5);
			ctx.stroke();
		}

		// Around it: twinkling sparkles (night) or little gears orbiting (day).
		ctx.shadowBlur = 8;
		ctx.shadowColor = glow;
		if (night) {
			for (var tw = 0; tw < 6; tw++) {
				var tx = Math.sin(tw * 2.3) * 44, ty = -30 - tw * 16;
				var tsz = 2 + 2.2 * Math.abs(Math.sin(lt / 160 + tw * 1.3));
				ctx.fillStyle = '#ffffff';
				ctx.beginPath();
				ctx.moveTo(tx, ty - tsz * 2); ctx.lineTo(tx + tsz * 0.5, ty); ctx.lineTo(tx, ty + tsz * 2); ctx.lineTo(tx - tsz * 0.5, ty); ctx.closePath();
				ctx.moveTo(tx - tsz * 2, ty); ctx.lineTo(tx, ty + tsz * 0.5); ctx.lineTo(tx + tsz * 2, ty); ctx.lineTo(tx, ty - tsz * 0.5); ctx.closePath();
				ctx.fill();
			}
		} else {
			for (var g = 0; g < 4; g++) {
				var ga = lt / 700 + g * Math.PI / 2;
				var gx = Math.cos(ga) * 46, gy = -64 + Math.sin(ga) * 40;
				ctx.save();
				ctx.translate(gx, gy);
				ctx.rotate(lt / 300 * (g % 2 ? 1 : -1));
				ctx.fillStyle = main;
				ctx.beginPath();
				for (var tooth = 0; tooth < 16; tooth++) {
					var ra = tooth * Math.PI / 8, rr = tooth % 2 ? 4 : 6;
					ctx.lineTo(Math.cos(ra) * rr, Math.sin(ra) * rr);
				}
				ctx.closePath();
				ctx.fill();
				ctx.fillStyle = deep;
				ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, Math.PI * 2); ctx.fill();
				ctx.restore();
			}
		}
		ctx.restore();
	}

	// A plain brown bucket hat sitting on a head at (x, y), for a head of radius r.
	function bucketHat(x, y, r, tilt) {
		ctx.save();
		ctx.translate(x, y - r * 0.5);
		ctx.rotate(tilt || 0);
		ctx.fillStyle = '#7a5230'; // short brim sloping down all round
		ctx.beginPath();
		ctx.moveTo(-r * 1.05, -r * 0.1);
		ctx.lineTo(r * 1.05, -r * 0.1);
		ctx.lineTo(r * 1.42, r * 0.32);
		ctx.quadraticCurveTo(0, r * 0.5, -r * 1.42, r * 0.32);
		ctx.closePath();
		ctx.fill();
		ctx.fillStyle = '#8b6038'; // rounded crown
		ctx.beginPath(); ctx.ellipse(0, -r * 0.12, r * 1.05, r * 0.78, 0, Math.PI, 0); ctx.fill();
		ctx.strokeStyle = 'rgba(60,35,15,0.5)'; // stitching rings
		ctx.lineWidth = Math.max(0.6, r * 0.06);
		ctx.beginPath(); ctx.ellipse(0, -r * 0.12, r * 0.7, r * 0.5, 0, Math.PI, 0); ctx.stroke();
		ctx.beginPath(); ctx.moveTo(-r * 1.2, r * 0.12); ctx.quadraticCurveTo(0, r * 0.3, r * 1.2, r * 0.12); ctx.stroke();
		ctx.restore();
	}

	// Draws whatever draw() paints as one flat silhouette colour, with a rim of rimColor
	// peeking out on the right (offset rimDx px). Uses two reusable offscreen canvases.
	var silCanvas = null, rimCanvas = null;
	function drawSilhouette(draw, color, rimColor, rimDx, alpha) {
		if (!silCanvas) { silCanvas = document.createElement('canvas'); rimCanvas = document.createElement('canvas'); }
		var cw = canvas.width, chh = canvas.height, scale = cw / W;
		[silCanvas, rimCanvas].forEach(function (c) { if (c.width !== cw || c.height !== chh) { c.width = cw; c.height = chh; } });
		var sctx = silCanvas.getContext('2d'), rctx = rimCanvas.getContext('2d');
		sctx.setTransform(1, 0, 0, 1, 0, 0);
		sctx.clearRect(0, 0, cw, chh);
		sctx.setTransform(scale, 0, 0, scale, 0, 0);
		var real = ctx;
		ctx = sctx; // the drawing helpers all use ctx
		try { draw(); } finally { ctx = real; }
		sctx.setTransform(1, 0, 0, 1, 0, 0);
		rctx.setTransform(1, 0, 0, 1, 0, 0);
		rctx.clearRect(0, 0, cw, chh);
		rctx.globalCompositeOperation = 'source-over';
		rctx.drawImage(silCanvas, 0, 0);
		rctx.globalCompositeOperation = 'source-in';
		rctx.fillStyle = rimColor;
		rctx.fillRect(0, 0, cw, chh);
		sctx.globalCompositeOperation = 'source-in';
		sctx.fillStyle = color;
		sctx.fillRect(0, 0, cw, chh);
		sctx.globalCompositeOperation = 'source-over';
		ctx.save();
		ctx.globalAlpha = alpha === undefined ? 1 : alpha;
		ctx.drawImage(rimCanvas, rimDx, 0, W, H);
		ctx.drawImage(silCanvas, 0, 0, W, H);
		ctx.restore();
	}

	function introSpeedLines(t, color) {
		ctx.strokeStyle = color;
		ctx.lineWidth = 2;
		for (var i = 0; i < 26; i++) {
			var a = i * 0.7 + t / 400, len = 120 + ((i * 53 + Math.floor(t / 60) * 17) % 120);
			ctx.beginPath();
			ctx.moveTo(W / 2 + Math.cos(a) * 60, H / 2 + Math.sin(a) * 60);
			ctx.lineTo(W / 2 + Math.cos(a) * (60 + len), H / 2 + Math.sin(a) * (60 + len));
			ctx.stroke();
		}
	}

	function introScene(t, a, b) { return t >= a && t < b ? (t - a) / (b - a) : -1; }
	function ease(p) { return 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3); }

	function crewHead(x, y, k, who) { // simple profile heads for the line-up
		var r = 20 * k;
		if (who === 'jotaro') { introFace(jotaroImg, JOTARO_FACE, x, y, r); ctx.fillStyle = '#16213f'; ctx.fillRect(x - r, y - r - 3, r * 2, 8 * k); ctx.fillRect(x - r - 8 * k, y - r + 3, r + 8 * k, 4 * k); return; }
		var skin = { polnareff: '#f0d2c0', avdol: '#8a5a3c', kakyoin: '#f0d2c0', joseph: '#f0d2c0', holhorse: '#e8c4a0' }[who];
		ctx.fillStyle = skin;
		ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
		ctx.lineWidth = 2.5; ctx.strokeStyle = '#111'; ctx.stroke();
		ctx.fillStyle = '#111'; ctx.fillRect(x - 10 * k, y - 3 * k, 6 * k, 3 * k); // eye, looking left
		if (who === 'polnareff') { ctx.fillStyle = '#d8dde6'; ctx.fillRect(x - 6 * k, y - r - 34 * k, 18 * k, 36 * k); }
		else if (who === 'avdol') { ctx.fillStyle = '#c0392b'; ctx.fillRect(x - r, y - r - 2, r * 2, 9 * k); ctx.fillStyle = '#ffd400'; ctx.fillRect(x - 4 * k, y - r, 8 * k, 6 * k); }
		else if (who === 'kakyoin') { ctx.fillStyle = '#7b5ea7'; ctx.beginPath(); ctx.arc(x + 4 * k, y - 8 * k, r * 0.95, Math.PI, Math.PI * 2.1); ctx.fill(); ctx.fillRect(x - r - 4 * k, y - 10 * k, 6 * k, 24 * k); }
		else if (who === 'holhorse') { ctx.fillStyle = '#6b4423'; ctx.fillRect(x - r - 12 * k, y - r + 2, r * 2 + 24 * k, 5 * k); ctx.fillRect(x - r + 3, y - r - 12 * k, r * 2 - 6, 15 * k); ctx.fillStyle = '#fff'; ctx.fillRect(x - r - 10 * k, y + 6 * k, 10 * k, 2 * k); }
		else if (who === 'joseph') { ctx.fillStyle = '#8a7a52'; ctx.fillRect(x - r - 10 * k, y - r + 2, r * 2 + 20 * k, 6 * k); ctx.fillRect(x - r + 2, y - r - 14 * k, r * 2 - 4, 16 * k); ctx.fillStyle = '#ccc'; ctx.fillRect(x - r + 2, y + 6 * k, r * 1.3, 10 * k); }
	}

	function introSun(x, y, r, now) {
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(now / 4000);
		ctx.strokeStyle = '#ffd36b'; ctx.lineWidth = 4;
		for (var i = 0; i < 14; i++) {
			ctx.rotate(Math.PI * 2 / 14);
			ctx.beginPath(); ctx.moveTo(r + 4, 0); ctx.quadraticCurveTo(r + 18, 8, r + 30, 0); ctx.stroke();
		}
		ctx.restore();
		ctx.fillStyle = '#e8622c';
		ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
		ctx.fillStyle = 'rgba(160,40,10,0.6)';
		[[-8, -6, 6], [10, 4, 5], [-2, 12, 4]].forEach(function (c) { ctx.beginPath(); ctx.arc(x + c[0], y + c[1], c[2], 0, Math.PI * 2); ctx.fill(); });
	}

	var INTRO_SCENES = [
		{ ms: 4200, draw: function (lt, p) { // the opening: alone in a prison cell, behind bars
			ctx.fillStyle = '#1c2230'; // the cell wall
			ctx.fillRect(-20, -20, W + 40, H + 40);
			ctx.strokeStyle = 'rgba(255,255,255,0.05)'; // bricks
			ctx.lineWidth = 1;
			for (var row = 0; row < 14; row++) {
				ctx.beginPath(); ctx.moveTo(0, row * 24 + 0.5); ctx.lineTo(W, row * 24 + 0.5); ctx.stroke();
				for (var col = 0; col < 9; col++) {
					var bx = col * 50 + (row % 2) * 25 + 0.5;
					ctx.beginPath(); ctx.moveTo(bx, row * 24); ctx.lineTo(bx, row * 24 + 24); ctx.stroke();
				}
			}
			ctx.fillStyle = '#141824'; // the floor
			ctx.fillRect(-20, 300, W + 40, 120);
			// A small barred window high up, and its beam of light across the cell.
			ctx.fillStyle = '#9fb4d8';
			ctx.fillRect(250, 40, 70, 46);
			ctx.fillStyle = '#1c2230';
			for (var wb = 0; wb < 4; wb++) ctx.fillRect(258 + wb * 17, 40, 4, 46);
			var beam = ctx.createLinearGradient(285, 86, 200, 320);
			beam.addColorStop(0, 'rgba(190,210,255,0.28)');
			beam.addColorStop(1, 'rgba(190,210,255,0)');
			ctx.fillStyle = beam;
			ctx.beginPath(); ctx.moveTo(250, 86); ctx.lineTo(320, 86); ctx.lineTo(260, 330); ctx.lineTo(120, 330); ctx.closePath(); ctx.fill();
			// A faint purple glow stirs behind him.
			var stir = Math.max(0, Math.min(1, (lt - 1400) / 1600));
			if (stir > 0) {
				var aura = ctx.createRadialGradient(170, 220, 10, 170, 220, 110);
				aura.addColorStop(0, 'rgba(155,92,255,' + (0.35 * stir) + ')');
				aura.addColorStop(1, 'rgba(155,92,255,0)');
				ctx.fillStyle = aura;
				ctx.fillRect(40, 90, 260, 260);
			}
			// The bench, and a dark silhouette sitting on it, head down, elbows on knees.
			ctx.fillStyle = '#3a3226';
			ctx.fillRect(90, 268, 170, 12);
			ctx.fillRect(98, 280, 8, 22); ctx.fillRect(244, 280, 8, 22);
			var sx = 172, sy = 268, breathe = Math.sin(lt / 600) * 1.5;
			ctx.strokeStyle = '#07090f';
			ctx.fillStyle = '#07090f';
			ctx.lineWidth = 7;
			ctx.lineCap = 'round';
			ctx.lineJoin = 'round';
			ctx.beginPath();
			ctx.moveTo(sx, sy - 2); ctx.lineTo(sx + 26, sy - 2); ctx.lineTo(sx + 30, sy + 32); // two legs, bent at the knee
			ctx.moveTo(sx, sy - 2); ctx.lineTo(sx + 18, sy); ctx.lineTo(sx + 16, sy + 32);
			ctx.moveTo(sx, sy - 2); ctx.lineTo(sx + 6, sy - 46 + breathe); // body, hunched forward
			ctx.moveTo(sx + 5, sy - 40 + breathe); ctx.lineTo(sx + 24, sy - 8); // two arms, elbows on knees
			ctx.moveTo(sx + 5, sy - 40 + breathe); ctx.lineTo(sx + 18, sy - 10);
			ctx.stroke();
			ctx.beginPath(); ctx.arc(sx + 14, sy - 58 + breathe, 12, 0, Math.PI * 2); ctx.fill(); // head, bowed
			// Cell bars across the front of everything.
			for (var bar = 0; bar < 9; bar++) {
				var x = 14 + bar * 47;
				var g = ctx.createLinearGradient(x, 0, x + 12, 0);
				g.addColorStop(0, '#2b2f38');
				g.addColorStop(0.5, '#6b7280');
				g.addColorStop(1, '#2b2f38');
				ctx.fillStyle = g;
				ctx.fillRect(x, -20, 12, H + 40);
			}
			ctx.fillStyle = '#3a3f4a'; // cross bars
			ctx.fillRect(-20, 54, W + 40, 10);
			ctx.fillRect(-20, 336, W + 40, 10);
			if (lt > 500) introText('Something is wrong with him.', W / 2, 26, 16, '#c9a6ff', { shadow: '#000', italic: true, alpha: (lt - 500) / 600 });
			if (lt > 2200) introText('Locked up... and it\'s his own choice.', W / 2, 380, 17, '#d8dcff', { shadow: '#000', italic: true, alpha: (lt - 2200) / 600 });
		} },
		{ ms: 3600, draw: function (lt, p) { // rumors of DIO: purple mist, sparkles, a shadow with red eyes
			ctx.fillStyle = '#0d0716';
			ctx.fillRect(-20, -20, W + 40, H + 40);
			for (var m = 0; m < 14; m++) { // drifting purple smoke
				var mx = 200 + Math.sin(m * 1.9 + lt / 1400) * 150, my = 210 + Math.cos(m * 2.7 + lt / 1700) * 110;
				var mr = 60 + (m * 23) % 50;
				var mg = ctx.createRadialGradient(mx, my, 4, mx, my, mr);
				mg.addColorStop(0, 'rgba(110,60,200,0.22)');
				mg.addColorStop(1, 'rgba(110,60,200,0)');
				ctx.fillStyle = mg;
				ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
			}
			// DIO's gold spirit rises in the mist as a near-black silhouette,
			// with only a faint yellow rim down its right side.
			var loom = ease(lt / 1800), SK = 2.3, sfx0 = 205, sfy = 430 - loom * 30;
			drawSilhouette(function () {
				spiritGhost(sfx0, sfy, SK, 'world', lt, 0);
				spiritGhost(sfx0, sfy, SK, 'world', lt, 0); // twice, so it's solid
			}, '#050308', 'rgba(255,200,70,' + (0.4 * loom) + ')', 3, loom);
			if (lt > 1400) { // its red eyes open
				var blink = Math.min(1, (lt - 1400) / 300), eyy = sfy + Math.sin(lt / 260) * 4 - 101 * SK;
				ctx.save();
				ctx.shadowColor = '#ff2a2a';
				ctx.shadowBlur = 16;
				ctx.fillStyle = '#ff3b3b';
				[-9, 0].forEach(function (ex) {
					var cx = sfx0 + ex * SK;
					ctx.beginPath();
					ctx.moveTo(cx - 4 * SK, eyy - 2 * SK * blink); ctx.lineTo(cx + 4 * SK, eyy); ctx.lineTo(cx - 4 * SK, eyy + 1.5 * SK * blink);
					ctx.closePath();
					ctx.fill();
				});
				ctx.restore();
			}
			for (var sp = 0; sp < 9; sp++) { // twinkling sparkles
				var sx = [40, 350, 90, 320, 60, 370, 150, 280, 200][sp], sy = [40, 70, 160, 190, 300, 290, 60, 330, 120][sp];
				var tw = 3 + 6 * Math.abs(Math.sin(lt / 300 + sp * 1.3));
				ctx.save();
				ctx.shadowColor = '#e8c8ff';
				ctx.shadowBlur = 12;
				ctx.fillStyle = '#ffffff';
				ctx.beginPath();
				ctx.moveTo(sx, sy - tw * 2); ctx.lineTo(sx + tw * 0.35, sy); ctx.lineTo(sx, sy + tw * 2); ctx.lineTo(sx - tw * 0.35, sy); ctx.closePath();
				ctx.moveTo(sx - tw * 2, sy); ctx.lineTo(sx, sy + tw * 0.35); ctx.lineTo(sx + tw * 2, sy); ctx.lineTo(sx, sy - tw * 0.35); ctx.closePath();
				ctx.fill();
				ctx.restore();
			}
			if (lt > 600) introText('Rumors of DIO', W / 2, 330, 26, '#ffd400', { shadow: '#3a0050', italic: true, alpha: (lt - 600) / 500 });
			if (lt > 1300) introText('have stirred him to action.', W / 2, 362, 20, '#e2d4ff', { shadow: '#000', italic: true, alpha: (lt - 1300) / 500 });
		} },
		{ ms: 3500, draw: function (lt, p, now) { // STAND PROUD slams in
			ctx.fillStyle = '#050008';
			ctx.fillRect(-20, -20, W + 40, H + 40);
			for (var i = 0; i < 40; i++) {
				ctx.fillStyle = 'rgba(255,255,255,' + (0.2 + 0.6 * Math.abs(Math.sin(now / 300 + i))) + ')';
				ctx.fillRect((i * 97) % W, (i * 61) % H, 2, 2);
			}
			var t1 = lt - 400, t2 = lt - 1100;
			if (t1 > 0) introText('STAND', W / 2, 160, 64, '#ffd400', { scale: Math.max(1, 3 - t1 / 120), shadow: '#8a2be2', italic: true });
			if (t2 > 0) introText('PROUD', W / 2, 232, 64, '#ff5050', { scale: Math.max(1, 3 - t2 / 120), shadow: '#8a2be2', italic: true });
			if (t1 > 0 && t1 < 120 || t2 > 0 && t2 < 120) s.shake = 10;
			if (lt > 2000) introText('the journey begins', W / 2, 300, 16, '#e0c8ff', { alpha: (lt - 2000) / 600 });
		} },
		{ ms: 4000, draw: function (lt, p, now) { // Jotaro's silhouette pose
			var g = ctx.createLinearGradient(0, 0, 0, H);
			g.addColorStop(0, '#120612'); g.addColorStop(0.5, '#3a0f22'); g.addColorStop(1, '#2a2440');
			ctx.fillStyle = g;
			ctx.fillRect(-20, -20, W + 40, H + 40);
			if (lt > 900) { // his guardian spirit rises up behind him, glowing purple
				var rise = ease((lt - 900) / 1300);
				spiritGhost(W / 2 - 34, 360 + (1 - rise) * 80, 2.5, 'star', lt, 0, { alpha: rise, noFade: true });
			}
			ctx.save();
			ctx.globalAlpha = 0.85;
			stickFigure(W / 2 + 10, 350, 2.2 - ease(p) * 0.2, 'jotaro', 0);
			ctx.restore();
			ctx.fillStyle = 'rgba(20,10,30,' + (0.55 - ease(p) * 0.35) + ')'; // silhouette fades up
			ctx.fillRect(-20, -20, W + 40, H + 40);
			if (lt > 1500) introText('JOTARO KUJO', W / 2, 52, 30, '#fff', { shadow: '#5a1030', italic: true, alpha: (lt - 1500) / 500 });
		} },
		{ ms: 3800, draw: function (lt, p, now) { // three friends study a photo of the pyramids, a spirit looming behind
			var bg = ctx.createLinearGradient(0, 0, 0, H);
			bg.addColorStop(0, '#fffaf0');
			bg.addColorStop(1, '#ffd27a');
			ctx.fillStyle = bg;
			ctx.fillRect(-20, -20, W + 40, H + 40);
			// The glowing spirit rises behind the group, smaller than the others' looming spirits.
			var rise = ease(lt / 1200);
			spiritGhost(205, 236 + (1 - rise) * 50, 1.35, 'star', lt, 0, { alpha: rise * 0.85, noFade: true }); // behind Jotaro
			// Three plain stick figures near the middle, looking down at the photo below them.
			var GY = 250; // where their feet are
			function friend(x, k, color, reach, jotaro, hat, band) {
				ctx.save();
				ctx.strokeStyle = color;
				ctx.fillStyle = color;
				ctx.lineWidth = 5 * k;
				ctx.lineCap = 'round';
				ctx.beginPath();
				ctx.moveTo(x, GY - 40 * k); ctx.lineTo(x - 11 * k, GY); // two legs
				ctx.moveTo(x, GY - 40 * k); ctx.lineTo(x + 11 * k, GY);
				ctx.moveTo(x, GY - 40 * k); ctx.lineTo(x, GY - 82 * k); // body
				var sy = GY - 74 * k;
				ctx.moveTo(x, sy); ctx.lineTo(x + reach * 24 * k, sy + 20 * k); // two arms, pointing down at it
				ctx.moveTo(x, sy); ctx.lineTo(x - reach * 14 * k, sy + 26 * k);
				ctx.stroke();
				ctx.restore();
				if (jotaro) { // his face icon and cap, as in his other scenes
					var fr = 15 * k, fy = GY - 98 * k;
					introFace(jotaroImg, JOTARO_FACE, x, fy, fr);
					ctx.fillStyle = '#16213f';
					ctx.fillRect(x - fr, fy - fr - 2 * k, fr * 2, 7 * k);
					ctx.fillRect(x, fy - fr + 3 * k, fr + 6 * k, 3 * k);
					return;
				}
				ctx.fillStyle = color;
				ctx.beginPath(); ctx.arc(x, GY - 98 * k, 13 * k, 0, Math.PI * 2); ctx.fill();
				ctx.fillStyle = '#fff'; // eyes glancing down toward the photo
				ctx.fillRect(x + reach * 4 * k - 1.5 * k, GY - 96 * k, 3 * k, 3 * k);
				if (hat) bucketHat(x, GY - 98 * k, 13 * k, -0.06);
				if (band) { // a plain red cloth headband, its knot tails fluttering behind
					var hr = 13 * k, by = GY - 98 * k - hr * 0.45, flap = Math.sin(lt / 140) * 3;
					ctx.fillStyle = '#c0392b';
					ctx.fillRect(x - hr, by - 3 * k, hr * 2, 6 * k);
					ctx.beginPath();
					ctx.moveTo(x - hr, by - 2 * k); ctx.lineTo(x - hr - 12 * k, by - 6 * k + flap); ctx.lineTo(x - hr - 10 * k, by + 1 * k + flap); ctx.closePath();
					ctx.moveTo(x - hr, by + 1 * k); ctx.lineTo(x - hr - 9 * k, by + 7 * k - flap); ctx.lineTo(x - hr - 5 * k, by + 9 * k - flap); ctx.closePath();
					ctx.fill();
				}
			}
			friend(110, 1.0, '#8e3b2a', 1, false, false, true);
			friend(300, 1.0, '#5b4a3a', -1, false, true);
			friend(205, 1.1, '#1d2b5c', 0.3, true);
			// The instant photo at the bottom of the screen, tilting into view.
			var pop = ease((lt - 300) / 600);
			ctx.save();
			ctx.translate(205, 328);
			ctx.rotate(-0.06 + (1 - pop) * 0.5);
			ctx.scale(0.5 + pop * 0.35, 0.5 + pop * 0.35);
			ctx.fillStyle = '#fbfbf5'; // white border
			ctx.shadowColor = 'rgba(0,0,0,0.35)';
			ctx.shadowBlur = 12;
			ctx.fillRect(-58, -62, 116, 128);
			ctx.shadowBlur = 0;
			var sky = ctx.createLinearGradient(0, -52, 0, 40);
			sky.addColorStop(0, '#f39c4a');
			sky.addColorStop(1, '#ffe0a3');
			ctx.fillStyle = sky;
			ctx.fillRect(-50, -54, 100, 94);
			ctx.fillStyle = '#ffef9a'; // sun
			ctx.beginPath(); ctx.arc(28, -30, 10, 0, Math.PI * 2); ctx.fill();
			ctx.fillStyle = '#d9a45a'; // sand
			ctx.fillRect(-50, 22, 100, 18);
			var pyr = [[-22, 22, 30, 42], [12, 22, 24, 32], [36, 22, 14, 20]];
			for (var q = 0; q < pyr.length; q++) { // three pyramids, lit on one side
				var px = pyr[q][0], py = pyr[q][1], hw = pyr[q][2], ph = pyr[q][3];
				ctx.fillStyle = '#c98a3e';
				ctx.beginPath(); ctx.moveTo(px - hw, py); ctx.lineTo(px, py - ph); ctx.lineTo(px + hw, py); ctx.closePath(); ctx.fill();
				ctx.fillStyle = '#a86f2c';
				ctx.beginPath(); ctx.moveTo(px, py - ph); ctx.lineTo(px + hw, py); ctx.lineTo(px, py); ctx.closePath(); ctx.fill();
			}
			ctx.restore();
			if (lt > 1500) introText('Next stop: EGYPT', W / 2, 40, 28, '#5a2a0a', { stroke: '#fff8e6', italic: true, alpha: (lt - 1500) / 500 });
		} },
		{ ms: 5000, draw: function (lt, p) { // the map: Japan to Egypt in 50 days
			ctx.fillStyle = '#0b1e3a';
			ctx.fillRect(-20, -20, W + 40, H + 40);
			ctx.fillStyle = '#2f5d3a';
			ctx.strokeStyle = '#183323';
			ctx.lineWidth = 2;
			INTRO_LAND.forEach(function (poly) {
				ctx.beginPath();
				poly.forEach(function (pt, i) { if (i) ctx.lineTo(pt[0], pt[1]); else ctx.moveTo(pt[0], pt[1]); });
				ctx.closePath(); ctx.fill(); ctx.stroke();
			});
			var prog = ease(p * 1.15) * (INTRO_ROUTE.length - 1);
			ctx.setLineDash([6, 5]);
			ctx.strokeStyle = '#ff5050';
			ctx.lineWidth = 3;
			ctx.beginPath();
			var tip = INTRO_ROUTE[0], r;
			for (r = 0; r <= Math.floor(prog) && r < INTRO_ROUTE.length; r++) {
				if (r) ctx.lineTo(INTRO_ROUTE[r].x, INTRO_ROUTE[r].y); else ctx.moveTo(INTRO_ROUTE[r].x, INTRO_ROUTE[r].y);
				tip = INTRO_ROUTE[r];
			}
			var seg = Math.floor(prog);
			if (seg < INTRO_ROUTE.length - 1) {
				var f = prog - seg, a0 = INTRO_ROUTE[seg], a1 = INTRO_ROUTE[seg + 1];
				tip = { x: a0.x + (a1.x - a0.x) * f, y: a0.y + (a1.y - a0.y) * f };
				ctx.lineTo(tip.x, tip.y);
			}
			ctx.stroke();
			ctx.setLineDash([]);
			for (r = 0; r <= seg && r < INTRO_ROUTE.length; r++) {
				ctx.fillStyle = '#ffd400';
				ctx.beginPath(); ctx.arc(INTRO_ROUTE[r].x, INTRO_ROUTE[r].y, 4, 0, Math.PI * 2); ctx.fill();
				introText(INTRO_ROUTE[r].name, INTRO_ROUTE[r].x, INTRO_ROUTE[r].y - 13, 11, '#fff', { stroke: '#000' });
			}
			introFace(jotaroImg, JOTARO_FACE, tip.x, tip.y, 9);
			introText('DAY ' + Math.min(50, Math.max(1, Math.round(ease(p * 1.15) * 50))) + ' / 50', W / 2, 44, 24, '#ffd400', { shadow: '#8a2be2' });
			introText('Japan → Egypt', W / 2, 372, 18, '#e0c8ff');
		} },
		{ ms: 4500, draw: function (lt, p) { // the crusaders line up in profile
			var g = ctx.createLinearGradient(0, 0, W, H);
			g.addColorStop(0, '#d9f0d0'); g.addColorStop(1, '#5d9a64');
			ctx.fillStyle = g;
			ctx.fillRect(-20, -20, W + 40, H + 40);
			var crew = ['polnareff', 'avdol', 'kakyoin', 'jotaro', 'joseph'];
			crew.forEach(function (who, i) {
				var showAt = i * 350;
				if (lt < showAt) return;
				var slide = ease((lt - showAt) / 450);
				var x = 50 + i * 75 + (1 - slide) * 200, y = 190 + i * 6;
				ctx.fillStyle = ['#2c3e50', '#8e2b20', '#1f6b45', '#1d2b5c', '#8a6e4a'][i]; // shoulders
				ctx.beginPath(); ctx.moveTo(x - 34, 420); ctx.lineTo(x - 26, y + 34); ctx.lineTo(x + 30, y + 34); ctx.lineTo(x + 38, 420); ctx.fill();
				crewHead(x, y, 1.6, who);
			});
			if (lt > 2200) introText('STARDUST CRUSADERS', W / 2, 60, 28, '#fff', { shadow: '#1d4d2a', italic: true, alpha: (lt - 2200) / 500 });
		} },
		{ ms: 3200, draw: function (lt, p, now) { // Avdol, his fire bird spirit, and a pink splash
			ctx.fillStyle = '#2a0a06';
			ctx.fillRect(-20, -20, W + 40, H + 40);
			for (var i = 0; i < 9; i++) { // fireballs
				var fx = 10 + ((((i * 71 - lt / 3) % 200) + 200) % 200), fy = 80 + ((i * 61) % 220); // flung to the left
				var fg = ctx.createRadialGradient(fx, fy, 2, fx, fy, 22);
				fg.addColorStop(0, '#fff3b0'); fg.addColorStop(0.5, '#ff9a1f'); fg.addColorStop(1, 'rgba(255,60,0,0)');
				ctx.fillStyle = fg;
				ctx.beginPath(); ctx.arc(fx, fy, 22, 0, Math.PI * 2); ctx.fill();
			}
			fireBird(165, 175, 1.55, lt, ease(lt / 500)); // his spirit rises beside him
			stickFigure(300, 330, 1.7, 'avdol', 0, Math.sin(lt / 80) * 6);
			var wipe = ease(Math.max(0, lt - 1400) / 900); // hot pink splash sweeps up
			ctx.fillStyle = wipe > 0 ? '#ff3fa4' : 'rgba(0,0,0,0)';
			ctx.beginPath();
			ctx.moveTo(-20, H + 20);
			for (var x = -20; x <= W + 20; x += 20) ctx.lineTo(x, H - wipe * 140 + Math.sin(x / 30 + lt / 150) * 14);
			ctx.lineTo(W + 20, H + 20);
			ctx.fill();
			introText('MOHAMMED AVDOL', W / 2, 40, 22, '#fff', { shadow: '#8e2b20', italic: true });
			if (lt > 700) introText('CROSSFIRE HURRICANE!', W / 2, 360, 22, '#fff', { shadow: '#8e2b20', italic: true, scale: 1 + Math.max(0, 0.4 - (lt - 700) / 400) });
		} },
		{ ms: 2800, draw: function (lt, p, now) { // Iggy and The Fool
			ctx.fillStyle = '#e8c98a';
			ctx.fillRect(-20, -20, W + 40, H + 40);
			for (var d = 0; d < 6; d++) { // dunes
				ctx.fillStyle = ['#d9b371', '#cfa45e', '#c4964f'][d % 3];
				ctx.beginPath(); ctx.ellipse(d * 90 - 20, 330 + (d % 2) * 20, 120, 50, 0, Math.PI, 0); ctx.fill();
			}
			var rise = ease(lt / 900); // The Fool rises out of the sand
			ctx.save();
			ctx.globalAlpha = 0.9;
			ctx.fillStyle = '#9a7a4a';
			ctx.beginPath(); ctx.ellipse(250, 300 - rise * 110, 46, 70 * rise + 4, 0, 0, Math.PI * 2); ctx.fill();
			ctx.fillStyle = '#7a5a30'; // mask face and feathers
			ctx.fillRect(232, 250 - rise * 110, 36, 26);
			for (var f = 0; f < 5; f++) { ctx.beginPath(); ctx.ellipse(220 + f * 15, 222 - rise * 110, 5, 18, (f - 2) * 0.3, 0, Math.PI * 2); ctx.fill(); }
			ctx.fillStyle = '#fff'; ctx.fillRect(238, 258 - rise * 110, 8, 4); ctx.fillRect(254, 258 - rise * 110, 8, 4);
			ctx.restore();
			for (var sp = 0; sp < 30; sp++) { // flying sand
				ctx.fillStyle = 'rgba(160,120,60,0.6)';
				ctx.fillRect(220 + ((sp * 37 + lt / 3) % 120) - 60, 330 - ((sp * 53 + lt / 4) % 160), 3, 3);
			}
			// Iggy: a little Boston terrier
			var ix = 110, iy = 320 + Math.abs(Math.sin(lt / 120)) * -4;
			ctx.fillStyle = '#1b1b1b';
			ctx.beginPath(); ctx.ellipse(ix, iy, 34, 18, 0, 0, Math.PI * 2); ctx.fill();
			ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(ix + 14, iy + 6, 14, 10, 0, 0, Math.PI * 2); ctx.fill();
			ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
			ctx.beginPath(); ctx.moveTo(ix - 22, iy + 12); ctx.lineTo(ix - 24, iy + 32); ctx.moveTo(ix - 8, iy + 14); ctx.lineTo(ix - 8, iy + 32);
			ctx.moveTo(ix + 14, iy + 14); ctx.lineTo(ix + 16, iy + 32); ctx.moveTo(ix + 26, iy + 12); ctx.lineTo(ix + 28, iy + 32); ctx.stroke();
			ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(ix + 40, iy - 14, 16, 0, Math.PI * 2); ctx.fill(); // head
			ctx.beginPath(); ctx.moveTo(ix + 30, iy - 26); ctx.lineTo(ix + 26, iy - 46); ctx.lineTo(ix + 40, iy - 30); ctx.fill(); // ears
			ctx.beginPath(); ctx.moveTo(ix + 46, iy - 28); ctx.lineTo(ix + 54, iy - 46); ctx.lineTo(ix + 56, iy - 24); ctx.fill();
			ctx.fillStyle = '#fff'; ctx.fillRect(ix + 38, iy - 28, 4, 18); // white blaze
			ctx.beginPath(); ctx.ellipse(ix + 48, iy - 6, 8, 6, 0, 0, Math.PI * 2); ctx.fill(); // muzzle
			ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(ix + 54, iy - 8, 2.5, 0, Math.PI * 2); ctx.fill();
			ctx.fillStyle = '#ffeb3b'; ctx.fillRect(ix + 32, iy - 19, 4, 3); ctx.fillRect(ix + 44, iy - 19, 4, 3); // eyes
			introText('IGGY', W / 2, 40, 30, '#fff', { shadow: '#5a3a1a', italic: true });
			if (lt > 800) introText('THE FOOL!', W / 2, 370, 26, '#6b4a20', { stroke: '#fff3d0', italic: true });
		} },
		{ ms: 4200, draw: function (lt, p, now) { // an old adventurer swings across a canyon on a thorny purple vine
			var sky = ctx.createLinearGradient(0, 0, 0, H);
			sky.addColorStop(0, '#ff9a4d');
			sky.addColorStop(1, '#ffd9a0');
			ctx.fillStyle = sky;
			ctx.fillRect(-20, -20, W + 40, H + 40);
			ctx.fillStyle = '#8a4b2a'; // canyon walls and the drop between them
			ctx.fillRect(-20, 300, 110, 120);
			ctx.fillRect(310, 280, 120, 140);
			ctx.fillStyle = '#5a2e1a';
			ctx.fillRect(90, 360, 220, 60);
			ctx.fillStyle = '#4a2a1a'; // a branch the vine is tied to
			ctx.fillRect(110, 40, 180, 10);
			// One big swing, from above the left cliff, down over the drop, up to the right cliff.
			var ax = 200, ay = 50, len = 200;
			var sw = Math.min(1, lt / 2600);
			var ang = -0.7 + 1.4 * (0.5 - 0.5 * Math.cos(Math.PI * sw));
			var hx = ax + Math.sin(ang) * len, hy = ay + Math.cos(ang) * len;
			ctx.save(); // the vine: purple, with thorns
			ctx.strokeStyle = '#8e44ad';
			ctx.shadowColor = '#d39bff';
			ctx.shadowBlur = 8;
			ctx.lineWidth = 5;
			ctx.lineCap = 'round';
			ctx.beginPath();
			ctx.moveTo(ax, ay);
			var segs = 14, sx, sy;
			for (var v = 1; v <= segs; v++) {
				var f = v / segs, wob = Math.sin(f * 9 + lt / 90) * 5 * (1 - f);
				sx = ax + Math.sin(ang) * len * f + Math.cos(ang) * wob;
				sy = ay + Math.cos(ang) * len * f - Math.sin(ang) * wob;
				ctx.lineTo(sx, sy);
			}
			ctx.stroke();
			ctx.shadowBlur = 0;
			ctx.fillStyle = '#6c2f8a';
			for (var th = 1; th < segs; th++) {
				var tf = th / segs, tx = ax + Math.sin(ang) * len * tf, ty = ay + Math.cos(ang) * len * tf, side = th % 2 ? 1 : -1;
				ctx.beginPath();
				ctx.moveTo(tx, ty);
				ctx.lineTo(tx + Math.cos(ang) * 9 * side, ty - Math.sin(ang) * 9 * side);
				ctx.lineTo(tx + Math.sin(ang) * 5, ty + Math.cos(ang) * 5);
				ctx.fill();
			}
			ctx.restore();
			// The adventurer hangs from the vine by both hands, arms up past his head, legs trailing.
			ctx.save();
			ctx.translate(hx, hy);
			ctx.rotate(-ang * 0.6);
			ctx.fillStyle = '#e8d2b0'; // head, between the raised arms
			ctx.beginPath(); ctx.arc(0, 24, 10, 0, Math.PI * 2); ctx.fill();
			ctx.fillStyle = '#e9e9e9'; // grey beard
			ctx.beginPath(); ctx.arc(0, 29, 6, 0, Math.PI); ctx.fill();
			ctx.fillStyle = '#222'; // eyes
			ctx.fillRect(-5, 21, 3, 3); ctx.fillRect(2, 21, 3, 3);
			ctx.strokeStyle = '#3b3b3b';
			ctx.lineWidth = 5;
			ctx.lineCap = 'round';
			ctx.beginPath();
			ctx.moveTo(-2, 0); ctx.lineTo(-13, 36); // two arms up to the vine
			ctx.moveTo(2, 0); ctx.lineTo(13, 36);
			ctx.moveTo(-13, 36); ctx.lineTo(0, 38); ctx.lineTo(13, 36); // shoulders
			ctx.moveTo(0, 38); ctx.lineTo(0, 72); // body
			var kick = sw < 1 ? Math.sin(lt / 120) * 10 : -6; // legs kick, then reach for the far cliff
			ctx.moveTo(0, 72); ctx.lineTo(-10 - kick, 102); // two legs
			ctx.moveTo(0, 72); ctx.lineTo(10 - kick, 102);
			ctx.stroke();
			bucketHat(0, 24, 11, 0); // bucket hat, on top so his raised arms don't hide it
			ctx.restore();
			var speed = Math.sin(Math.PI * sw); // whoosh lines trail behind him, strongest mid-swing
			for (var w = 0; w < 6 && speed > 0.05; w++) {
				ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 - w * 0.07) * speed + ')';
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.moveTo(hx - Math.cos(ang) * (20 + w * 10), hy + 30 + w * 6);
				ctx.lineTo(hx - Math.cos(ang) * (44 + w * 10 + speed * 30), hy + 30 + w * 6);
				ctx.stroke();
			}
			// His trademark gag: he calls your next line... then you say it.
			if (lt > 300) introText('"Your next line is..."', W / 2, 82, 22, '#5a1f78', { stroke: '#fff0d6', italic: true, alpha: (lt - 300) / 300 });
			if (lt > 2300) introText('"I can\'t believe he swung away!"', W / 2, 372, 20, '#5a1f78', { stroke: '#fff0d6', italic: true, scale: 1 + Math.max(0, 0.3 - (lt - 2300) / 400) });
		} },
		{ ms: 3200, draw: function (lt, p, now) { // Polnareff vs Hol Horse
			ctx.fillStyle = '#f3e3c3';
			ctx.fillRect(-20, -20, W + 40, H + 40);
			ctx.fillStyle = '#d9c39a'; // street and walls
			ctx.fillRect(-20, 300, W + 40, 120);
			ctx.fillStyle = '#e8d2a6';
			ctx.fillRect(0, 120, 110, 180); ctx.fillRect(300, 100, 110, 200);
			stickFigure(90, 330, 1.2, 'holhorse', 0, 0); // Hol Horse aims Emperor
			ctx.fillStyle = '#555'; ctx.fillRect(124, 236, 22, 6); ctx.fillRect(124, 236, 6, 12);
			stickFigure(300, 330, 1.2, 'polnareff', 0);
			var stab = Math.sin(lt / 40) * 10; // Silver Chariot thrusts its rapier
			ctx.save(); ctx.globalAlpha = 0.85;
			stickFigure(250, 320, 1.1, 'chariot', 0, stab);
			ctx.restore();
			ctx.strokeStyle = '#e8eef5'; ctx.lineWidth = 3;
			ctx.beginPath(); ctx.moveTo(282, 240 + stab); ctx.lineTo(210 - stab, 236 + stab); ctx.stroke();
			for (var bl = 0; bl < 4; bl++) { // curving bullets, cut down mid-air
				var k = ((lt / 700) + bl * 0.25) % 1;
				var bx = 150 + k * 80, by = 238 - Math.sin(k * Math.PI) * (40 + bl * 12);
				if (k < 0.85) { ctx.fillStyle = '#c9a227'; ctx.beginPath(); ctx.ellipse(bx, by, 6, 3, 0, 0, Math.PI * 2); ctx.fill(); }
				else { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bx, by, 10 * (1 - (k - 0.85) / 0.15) + 2, 0, Math.PI * 2); ctx.fill(); }
			}
			introText('HOL HORSE', 90, 360, 18, '#7a5230', { stroke: '#fff', italic: true });
			introText('J.P. POLNAREFF', 300, 360, 18, '#2c3e50', { stroke: '#fff', italic: true });
			if (lt > 500) introText('EMPEROR!', 100, 60, 24, '#c9a227', { shadow: '#5a3a00', italic: true });
			if (lt > 1200) introText('SILVER CHARIOT!', 290, 96, 22, '#c9d1d9', { shadow: '#2c3e50', italic: true });
		} },
		{ ms: 8600, draw: function (lt, p, now) { // Kakyoin's emerald web over Cairo; DIO stops time and throws knives; a last splash hits the clock
			var g = ctx.createLinearGradient(0, 0, 0, H);
			g.addColorStop(0, '#2a1a10'); g.addColorStop(1, '#5a3a1c');
			ctx.fillStyle = g;
			ctx.fillRect(-20, -20, W + 40, H + 40);
			for (var b = 0; b < 12; b++) { // city blocks with lit windows
				var bx = b * 36 - 10, bh = 60 + ((b * 37) % 70);
				ctx.fillStyle = '#3d2814';
				ctx.fillRect(bx, H - bh - 40, 32, bh + 40);
				ctx.fillStyle = 'rgba(255,200,110,0.55)';
				for (var wy = 0; wy < bh; wy += 14) if ((b + wy) % 3) ctx.fillRect(bx + 6 + (wy % 2) * 12, H - bh - 30 + wy, 4, 5);
			}
			ctx.fillStyle = '#3a3a55'; // domed tower
			ctx.fillRect(170, 200, 70, 200);
			ctx.fillStyle = '#c9b07a';
			ctx.fillRect(166, 200, 78, 30);
			ctx.fillStyle = '#2a2140';
			ctx.beginPath(); ctx.arc(205, 200, 38, Math.PI, 0); ctx.fill();
			ctx.save(); // a clock face on the tower, stuck at three o'clock
			ctx.translate(205, 272);
			ctx.fillStyle = '#c9b07a';
			ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill();
			ctx.fillStyle = '#f6edd2';
			ctx.shadowColor = 'rgba(255,230,160,0.8)'; ctx.shadowBlur = 10;
			ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.fill();
			ctx.shadowBlur = 0;
			ctx.fillStyle = '#2a2140';
			for (var hr = 0; hr < 12; hr++) { // hour marks
				var ha = hr / 12 * Math.PI * 2;
				ctx.fillRect(Math.sin(ha) * 18 - 1.5, -Math.cos(ha) * 18 - 1.5, 3, 3);
			}
			ctx.strokeStyle = '#2a2140'; ctx.lineCap = 'round';
			ctx.lineWidth = 3.5; // hour hand on the 3
			ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(12, 0); ctx.stroke();
			ctx.lineWidth = 2.5; // minute hand on the 12
			ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -17); ctx.stroke();
			ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fillStyle = '#2a2140'; ctx.fill();
			ctx.restore();
			ctx.strokeStyle = '#2b2b38'; ctx.lineWidth = 2; // radio mast
			ctx.beginPath();
			ctx.moveTo(40, 400); ctx.lineTo(60, 250); ctx.lineTo(80, 400);
			for (var m = 260; m < 400; m += 22) { ctx.moveTo(60 - (m - 250) / 7.5, m); ctx.lineTo(60 + (m - 250) / 7.5, m + 22); ctx.moveTo(60 + (m - 250) / 7.5, m); ctx.lineTo(60 - (m - 250) / 7.5, m + 22); }
			ctx.stroke();
			ctx.save(); // the emerald threads stretch out across the city, and are gone once DIO stops time
			ctx.globalAlpha = Math.max(0, Math.min(1, 1 - (lt - 3800) / 400));
			ctx.shadowColor = '#5dff8f'; ctx.shadowBlur = 8;
			ctx.strokeStyle = 'rgba(110,255,150,0.85)'; ctx.lineWidth = 2;
			var grow = ease(lt / 1600);
			for (var i = 0; i < 18; i++) {
				var y1 = 20 + ((i * 53) % 330), y2 = 30 + ((i * 97 + 40) % 340);
				var x1 = -10, x2 = W + 10;
				if (i % 2) { x1 = W + 10; x2 = -10; }
				ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + (x2 - x1) * grow, y1 + (y2 - y1) * grow); ctx.stroke();
			}
			ctx.restore();
			// After his last splash Kakyoin topples off the mast and falls, the dagger with him.
			var kFall = Math.max(0, lt - 6750) / 1000;
			var kakFall = function () {
				ctx.translate(60, 200 + kFall * kFall * 260);
				ctx.rotate(-kFall * 1.4);
				ctx.translate(-60, -200);
			};
			ctx.save();
			kakFall();
			stickFigure(60, 250, 0.75, 'kakyoin', 0, 0); // Kakyoin on the mast, pointing
			ctx.restore();
			ctx.fillStyle = '#3a1030'; // DIO on the dome, cape flapping
			ctx.beginPath(); ctx.moveTo(198, 162); ctx.lineTo(190 + Math.sin(now / 150) * 3, 128); ctx.lineTo(214, 128); ctx.fill();
			stickFigure(205, 162, 0.42, 'dio', 0);
			ctx.fillStyle = '#d8c9a0'; // Joseph watching in the foreground
			ctx.beginPath(); ctx.moveTo(330, 420); ctx.lineTo(320, 300); ctx.lineTo(410, 290); ctx.lineTo(420, 420); ctx.fill();
			crewHead(355, 270, 1.7, 'joseph');
			introText('HIEROPHANT GREEN', W / 2, 36, 22, '#bfffd0', { shadow: '#0a3a1a', italic: true });
			if (lt > 1400 && lt < 3400) introText('20m EMERALD SPLASH!', W / 2, 380, 22, '#5dff8f', { shadow: '#0a3a1a', italic: true, scale: 1 + Math.max(0, 0.4 - (lt - 1400) / 400) });
			var emerald = function (ex, ey, ang, size, alpha) { // one emerald shard, glowing
				ctx.save();
				ctx.globalAlpha = alpha;
				ctx.translate(ex, ey);
				ctx.rotate(ang);
				ctx.shadowColor = '#5dff8f'; ctx.shadowBlur = 10;
				ctx.fillStyle = '#7dffa8';
				ctx.beginPath(); ctx.moveTo(size, 0); ctx.lineTo(0, -size * 0.45); ctx.lineTo(-size * 0.7, 0); ctx.lineTo(0, size * 0.45); ctx.closePath(); ctx.fill();
				ctx.fillStyle = '#e8fff0';
				ctx.beginPath(); ctx.moveTo(size * 0.5, 0); ctx.lineTo(0, -size * 0.18); ctx.lineTo(-size * 0.2, 0); ctx.closePath(); ctx.fill();
				ctx.restore();
			};
			var kx0 = 74, ky0 = 232; // Kakyoin's hand
			// DIO's gold spirit steps out to guard him as the emeralds close in, gone again after ZA WARUDO.
			var guard = Math.min(1, Math.max(0, (lt - 1750) / 250)) * Math.min(1, Math.max(0, 1 - (lt - 3800) / 400));
			if (guard > 0) spiritGhost(172, 196, 0.72, 'world', lt, lt < 3400 ? Math.sin(lt / 45) * 12 : 0, { alpha: guard });
			if (lt > 1400 && lt < 5600) { // the splash: a stream of emeralds streaking at DIO, frozen when time stops
				var bt = Math.min(lt, 3400);
				var toA = Math.atan2(150 - ky0, 205 - kx0);
				for (var es = 0; es < 22; es++) {
					var born = 1400 + es * 85;
					if (bt < born) break;
					var ef = (bt - born) / 650;
					var spread = ((es * 37) % 11 - 5) * 3;
					var hitF = 0.72; // where the spirit's fists meet them
					var ex, ey, ea = toA;
					if (ef < hitF || born < 1750) {
						if (ef > 1.5) continue;
						ex = kx0 + (205 - kx0) * ef - Math.sin(toA) * spread; ey = ky0 + (150 - ky0) * ef + Math.cos(toA) * spread;
					} else { // punched away, scattering up and down
						var off = (ef - hitF) * 260, dir = es % 2 ? -1 : 1;
						if (off > 220) continue;
						ex = kx0 + (205 - kx0) * hitF - off * 0.55; ey = ky0 + (150 - ky0) * hitF + dir * off * 0.8;
						ea = toA + Math.PI + dir * 0.9 + off / 40;
					}
					emerald(ex, ey, ea, 11 + (es % 3) * 3, lt < 5300 ? 1 : (5600 - lt) / 300);
				}
			}
			var resumed = Math.min(1, Math.max(0, (lt - 5600) / 300)); // time moves again
			if (lt > 3400 && resumed < 1) { // DIO answers: ZA WARUDO, then a fan of knives that stops dead in the air
				var zt = lt - 3400, dx = 205, dy = 150;
				ctx.save();
				ctx.globalAlpha = 1 - resumed;
				ctx.save(); // a brief time-stop bubble: colours invert inside it, the world goes grey after
				var rad = zt < 500 ? ease(zt / 500) * 330 : Math.max(0, 330 - (zt - 500) * 1.2);
				ctx.globalCompositeOperation = 'difference';
				ctx.fillStyle = '#e8d8ff';
				ctx.beginPath(); ctx.arc(dx, dy, rad, 0, Math.PI * 2); ctx.fill();
				ctx.restore();
				ctx.fillStyle = 'rgba(150,140,180,' + Math.min(0.35, zt / 800) + ')';
				ctx.fillRect(-20, -20, W + 40, H + 40);
				if (zt < 120) s.shake = 10;
				if (zt < 1100) introText('ZA WARUDO!', W / 2, 90, 34, '#ffd84a', { shadow: '#3a0050', italic: true, scale: 1 + Math.max(0, 0.5 - zt / 300) });
				var throwT = zt - 500, frozen = zt > 1500;
				if (throwT > 0) {
					var n = 16;
					for (var k = 0; k < n; k++) { // knives fan out from DIO, mostly toward Kakyoin and the street
						var a = Math.PI * 0.35 + k * (Math.PI * 0.85 / (n - 1));
						var reach = 70 + (k % 3) * 28;
						var f = ease(Math.min(1, (throwT - (k % 5) * 60) / 900));
						if (f <= 0) continue;
						var kx = dx + Math.cos(a) * reach * f * 1.6, ky = dy + Math.sin(a) * reach * f * 1.6;
						ctx.save();
						ctx.translate(kx, ky);
						ctx.rotate(a);
						ctx.scale(1.6, 1.6);
						ctx.fillStyle = '#e8e8f0';
						ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-2, -3); ctx.lineTo(-2, 3); ctx.closePath(); ctx.fill();
						ctx.fillStyle = '#c9a227';
						ctx.fillRect(-4, -4, 2, 8);
						ctx.fillRect(-9, -1.5, 5, 3);
						ctx.restore();
						if (!frozen && f < 1) {
							ctx.strokeStyle = 'rgba(232,232,240,0.35)';
							ctx.lineWidth = 2;
							ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(kx - Math.cos(a) * 18, ky - Math.sin(a) * 18); ctx.stroke();
						}
					}
				}
				if (frozen) introText('...and time stands still.', W / 2, 380, 20, '#fff', { shadow: '#2a0050', italic: true, alpha: (zt - 1500) / 300 });
				ctx.restore();
			}
			if (lt > 4900) { // in the stopped time DIO left a dagger right at Kakyoin's throat
				var tp = Math.min(1, (lt - 4900) / 120);
				ctx.save();
				kakFall();
				ctx.translate(77, 192);
				ctx.rotate(Math.PI); // pointing left, at his neck
				ctx.scale(1.6 * tp, 1.6 * tp);
				ctx.fillStyle = '#e8e8f0';
				ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-2, -3); ctx.lineTo(-2, 3); ctx.closePath(); ctx.fill();
				ctx.fillStyle = '#c9a227';
				ctx.fillRect(-4, -4, 2, 8);
				ctx.fillRect(-9, -1.5, 5, 3);
				ctx.restore();
			}
			if (lt > 5700 && lt < 6600) { // time moves again: Joseph sees the dagger, in a speech bubble by his head
				var pop = Math.min(1, (lt - 5700) / 150);
				ctx.save();
				ctx.translate(318, 205);
				ctx.scale(pop, pop);
				ctx.fillStyle = '#fff';
				ctx.strokeStyle = '#111';
				ctx.lineWidth = 2.5;
				ctx.beginPath();
				ctx.ellipse(0, 0, 70, 26, 0, 0, Math.PI * 2);
				ctx.moveTo(22, 20); ctx.lineTo(34, 46); ctx.lineTo(38, 18); // tail toward his head
				ctx.fill(); ctx.stroke();
				ctx.fillRect(18, 14, 24, 8); // hide the ellipse edge under the tail
				ctx.restore();
				introText('OH MY GOD!', 318, 205, 19, '#c0182b', { italic: true, scale: pop });
				}
			if (lt > 6600) { // Kakyoin's last splash smashes the clock face: the clue that time stopped
				var ct = lt - 6600, hit = ct >= 380;
				var cA = Math.atan2(272 - ky0, 205 - kx0);
				if (!hit) for (var cs = 0; cs < 6; cs++) {
					var cf = Math.min(1, ct / 380) - cs * 0.08;
					if (cf > 0) emerald(kx0 + (205 - kx0) * cf, ky0 + (272 - ky0) * cf, cA, 16 - cs, 1 - cs * 0.12);
				}
				if (hit) {
					var it = ct - 380;
					if (it < 120) s.shake = 12;
					ctx.save(); // cracks across the clock face
					ctx.translate(205, 272);
					ctx.strokeStyle = '#1a1424'; ctx.lineWidth = 2; ctx.lineCap = 'round';
					var crack = Math.min(1, it / 150);
					[[0.3, 26], [1.4, 22], [2.3, 25], [3.3, 20], [4.4, 24], [5.4, 21]].forEach(function (c) {
						ctx.beginPath(); ctx.moveTo(0, 0);
						ctx.lineTo(Math.cos(c[0]) * c[1] * 0.5 * crack + 3, Math.sin(c[0]) * c[1] * 0.5 * crack - 2);
						ctx.lineTo(Math.cos(c[0] + 0.2) * c[1] * crack, Math.sin(c[0] + 0.2) * c[1] * crack);
						ctx.stroke();
					});
					ctx.restore();
					if (it < 700) { // a burst of emeralds and glass off the clock
						var bf = ease(it / 700);
						for (var bs = 0; bs < 12; bs++) {
							var ba = bs / 12 * Math.PI * 2;
							emerald(205 + Math.cos(ba) * 70 * bf, 272 + Math.sin(ba) * 70 * bf, ba, 10, 1 - it / 700);
						}
						ctx.fillStyle = 'rgba(200,255,220,' + (0.5 - it / 1400) + ')';
						ctx.beginPath(); ctx.arc(205, 272, 30 + it / 10, 0, Math.PI * 2); ctx.fill();
					}
					introText('CRASH!', 290, 248, 24, '#bfffd0', { shadow: '#0a3a1a', italic: true, scale: 1 + Math.max(0, 0.5 - it / 300), alpha: 1.4 - it / 900 });
					introText('A last splash... right at the clock!', W / 2, 380, 19, '#bfffd0', { shadow: '#0a3a1a', italic: true, alpha: it / 150 });
				}
			}
		} },
		{ ms: 4500, draw: function (lt, p, now) { // DIO waits in Egypt
			var sky = ctx.createLinearGradient(0, 0, 0, H);
			sky.addColorStop(0, '#ff7a3d'); sky.addColorStop(0.6, '#ffc46b'); sky.addColorStop(0.61, '#d9a55b'); sky.addColorStop(1, '#b07b3c');
			ctx.fillStyle = sky;
			ctx.fillRect(-20, -20, W + 40, H + 40);
			ctx.fillStyle = '#8a5a2b'; // pyramid
			ctx.beginPath(); ctx.moveTo(220, 245); ctx.lineTo(300, 160); ctx.lineTo(380, 245); ctx.fill();
			var jx = Math.min(110, -40 + lt / 10);
			stickFigure(jx, 330, 1.2, 'jotaro', jx < 110 ? lt / 90 : 0);
			if (lt > 1500) {
				ctx.save();
				ctx.globalAlpha = Math.min(1, (lt - 1500) / 500);
				ctx.fillStyle = 'rgba(255,212,0,0.25)';
				ctx.beginPath(); ctx.arc(290, 260, 70 + Math.sin(now / 120) * 6, 0, Math.PI * 2); ctx.fill();
				stickFigure(290, 330, 1.2, 'dio', 0);
				ctx.restore();
				introText('DIO', 290, 362, 28, '#ffd400', { shadow: '#5a0000', italic: true, alpha: (lt - 1900) / 400 });
			}
			if (lt > 2600) introText('"You thought it was the end?"', W / 2, 40, 16, '#3a0a0a', { stroke: '#ffe9b0', alpha: (lt - 2600) / 500 });
		} },
		{ ms: 5500, draw: function (lt) { // ORA ORA vs MUDA MUDA
			ctx.fillStyle = '#12051f';
			ctx.fillRect(-20, -20, W + 40, H + 40);
			introSpeedLines(s.introT, 'rgba(255,255,255,0.12)');
			// Each fighter's guardian spirit looms behind them, ghostly, and throws the punches.
			spiritGhost(112, 345, 1.55, 'star', lt, Math.sin(lt / 25) * 14);
			spiritGhost(288, 345, 1.55, 'world', lt, Math.sin(lt / 25 + 1.5) * 14);
			stickFigure(58, 375, 0.95, 'jotaro', 0, 0);
			stickFigure(342, 375, 0.95, 'dio', 0, 0);
			for (var fi = 0; fi < 14; fi++) {
				var ph = (lt / 90 + fi * 0.37) % 1, fy = 170 + ((fi * 37) % 110);
				ctx.fillStyle = '#b07bff';
				ctx.beginPath(); ctx.arc(110 + ph * 85, fy, 9, 0, Math.PI * 2); ctx.fill();
				ctx.fillStyle = '#ffd94a';
				ctx.beginPath(); ctx.arc(290 - ph * 85, fy + 8, 9, 0, Math.PI * 2); ctx.fill();
			}
			if (Math.floor(lt / 80) % 2) {
				ctx.fillStyle = 'rgba(255,255,255,0.85)';
				ctx.beginPath(); ctx.arc(W / 2, 225, 18 + Math.random() * 10, 0, Math.PI * 2); ctx.fill();
			}
			var jig = function () { return (Math.random() - 0.5) * 4; };
			introText('ORA ORA ORA!', 118 + jig(), 70 + jig(), 24, '#c77dff', { shadow: '#2a0050', italic: true, rot: -0.12 });
			introText('MUDA MUDA MUDA!', 282 + jig(), 120 + jig(), 22, '#ffd400', { shadow: '#5a3a00', italic: true, rot: 0.12 });
			s.shake = 3;
		} },
		{ ms: 3500, draw: function (lt) { // ZA WARUDO, then the Road Roller
			ctx.fillStyle = lt < 1500 ? '#d8d0b8' : '#20102e';
			ctx.fillRect(-20, -20, W + 40, H + 40);
			if (lt < 1500) {
				ctx.fillStyle = 'rgba(80,0,140,0.35)';
				ctx.beginPath(); ctx.arc(W / 2, H / 2, ease(lt / 700) * 330, 0, Math.PI * 2); ctx.fill();
				introText('ZA WARUDO!', W / 2, H / 2, 46, '#111', { stroke: '#fff', italic: true });
				introText('TOKI WO TOMARE', W / 2, H / 2 + 44, 16, '#333', { stroke: '#fff', alpha: lt / 600 });
			} else {
				var d = lt - 1500;
				ctx.save();
				ctx.translate(W / 2 + 10, -60 + ease(d / 700) * 290);
				ctx.scale(1.3, 1.3);
				drawRoadRollerShape();
				ctx.restore();
				if (d > 700 && d < 820) s.shake = 16;
				introText('ROAD ROLLER DA!', W / 2, 60, 34, '#ffd400', { shadow: '#8a0000', italic: true, scale: 1 + Math.max(0, 0.6 - d / 500) });
			}
		} },
		{ ms: 4200, draw: function (lt) { // a road roller flattens a stick figure into a snake
			ctx.fillStyle = '#1a0f2b';
			ctx.fillRect(-20, -20, W + 40, H + 40);
			ctx.fillStyle = '#2c1d44'; // ground
			ctx.fillRect(-20, 300, W + 40, 140);
			var gx = 105, gy = 300; // where the figure stands
			var drop = ease((lt - 400) / 500); // the roller falls from 400ms to 900ms
			var flat = lt >= 900;
			if (!flat) { // a plain stick figure, two arms and two legs, looking up in alarm
				ctx.strokeStyle = '#e9e4ff';
				ctx.lineWidth = 5;
				ctx.lineCap = 'round';
				ctx.beginPath();
				ctx.moveTo(gx, gy - 40); ctx.lineTo(gx - 12, gy); // legs
				ctx.moveTo(gx, gy - 40); ctx.lineTo(gx + 12, gy);
				ctx.moveTo(gx, gy - 40); ctx.lineTo(gx, gy - 82); // body
				ctx.moveTo(gx, gy - 72); ctx.lineTo(gx - 22, gy - 96); // arms up
				ctx.moveTo(gx, gy - 72); ctx.lineTo(gx + 22, gy - 96);
				ctx.stroke();
				ctx.fillStyle = '#e9e4ff';
				ctx.beginPath(); ctx.arc(gx, gy - 98, 15, 0, Math.PI * 2); ctx.fill();
				ctx.fillStyle = '#1a0f2b'; // wide eyes and an "O" mouth
				ctx.beginPath(); ctx.arc(gx - 5, gy - 101, 2.5, 0, Math.PI * 2); ctx.arc(gx + 5, gy - 101, 2.5, 0, Math.PI * 2); ctx.fill();
				ctx.beginPath(); ctx.arc(gx, gy - 92, 3, 0, Math.PI * 2); ctx.fill();
				if (lt < 400) introText('!', gx + 26, gy - 128, 30, '#ffd400', { shadow: '#5a0000' });
			} else { // flattened on the ground
				ctx.fillStyle = '#e9e4ff';
				ctx.beginPath(); ctx.ellipse(gx, gy - 3, 42, 5, 0, 0, Math.PI * 2); ctx.fill();
			}
			// The road roller drops on the figure, then lifts away.
			var lift = lt > 1300 ? ease((lt - 1300) / 500) : 0;
			if (lift < 1) {
				ctx.save();
				ctx.translate(gx, -132 + drop * 380 - lift * 420);
				ctx.scale(0.9, 0.9);
				drawRoadRollerShape();
				ctx.restore();
			}
			if (lt >= 900 && lt < 1020) s.shake = 16;
			if (lt >= 900 && lt < 1500) introText('SQUASH!', gx + 40, 170, 34, '#ffd400', { shadow: '#8a0000', italic: true });
			if (lt > 1700) { // the arrow grows from the flat figure toward the snake
				var a = ease((lt - 1700) / 400), ax0 = 160, ax1 = 160 + a * 70;
				ctx.strokeStyle = '#ffd400';
				ctx.fillStyle = '#ffd400';
				ctx.lineWidth = 6;
				ctx.beginPath(); ctx.moveTo(ax0, gy - 20); ctx.lineTo(ax1, gy - 20); ctx.stroke();
				ctx.beginPath(); ctx.moveTo(ax1 + 14, gy - 20); ctx.lineTo(ax1, gy - 31); ctx.lineTo(ax1, gy - 9); ctx.closePath(); ctx.fill();
			}
			if (lt > 2100) { // ...and out slithers a snake
				var sIn = ease((lt - 2100) / 600), n = 7;
				for (var i = 0; i < n; i++) { // tail on the left, head last on the right
					var sx = 262 + i * 18 - (1 - sIn) * 40;
					var sy = gy - 16 + Math.sin(lt / 110 - i * 0.9) * 6;
					ctx.globalAlpha = sIn;
					ctx.fillStyle = i === n - 1 ? '#4f8fbf' : 'hsl(205, 50%, ' + (40 - i * 2) + '%)';
					roundRect(sx - 8, sy - 8, 16, 16, 5);
					ctx.fill();
					if (i === n - 1) { // its head: two eyes and a flicking tongue
						ctx.fillStyle = '#fff';
						ctx.fillRect(sx + 1, sy - 4, 3, 3); ctx.fillRect(sx + 1, sy + 1, 3, 3);
						if (Math.floor(lt / 200) % 2) { ctx.fillStyle = '#ff4d6d'; ctx.fillRect(sx + 8, sy - 1, 7, 2); }
					} else if (i % 2) {
						ctx.fillStyle = '#d4a017';
						ctx.beginPath(); ctx.arc(sx, sy, 2.6, 0, Math.PI * 2); ctx.fill();
					}
				}
				ctx.globalAlpha = 1;
			}
			if (lt > 2700) introText('...and became a snake!', W / 2, 380, 22, '#fff', { shadow: '#5a2a8a', italic: true, alpha: (lt - 2700) / 400 });
		} },
		{ ms: 5000, draw: function (lt, p, now) { // title card
			var bg = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, 300);
			bg.addColorStop(0, '#3a1466'); bg.addColorStop(1, '#07020f');
			ctx.fillStyle = bg;
			ctx.fillRect(-20, -20, W + 40, H + 40);
			introSpeedLines(s.introT, 'rgba(255,212,0,0.08)');
			introText("SNAKE'S", W / 2, 120, 26, '#fff', { alpha: lt / 400, italic: true });
			introText('BIZARRE', W / 2, 170, 52, '#ffd400', { scale: Math.max(1, 2.4 - lt / 200), shadow: '#8a2be2', italic: true });
			introText('ADVENTURE', W / 2, 225, 46, '#ffd400', { scale: Math.max(1, 2.4 - (lt - 300) / 200), alpha: (lt - 300) / 200, shadow: '#8a2be2', italic: true });
			introText('a snake fight against DIO', W / 2, 270, 16, '#e0c8ff', { alpha: (lt - 1200) / 500 });
			var sx = -40 + (lt / 8) % (W + 120);
			for (var si = 5; si >= 1; si--) {
				ctx.fillStyle = 'hsl(205,50%,' + (40 - si * 3) + '%)';
				roundRect(sx - si * 20, 330 + Math.sin((sx - si * 20) / 30) * 6, 18, 18, 5);
				ctx.fill();
			}
			introFace(jotaroImg, JOTARO_FACE, sx + 10, 339 + Math.sin(sx / 30) * 6, 13);
			if (lt > 2500 && Math.floor(now / 400) % 2) introText('Press Space to fight', W / 2, 385, 15, '#fff');
		} }
	];

	var INTRO_MAX_MS = 110000; // a safety net in case the player never says the song finished

	function introLength() { return INTRO_SCENES.reduce(function (sum, sc) { return sum + sc.ms; }, 0); }

	function drawIntro(now) {
		var t = s.introT, start = 0, i;
		ctx.save();
		ctx.clearRect(0, 0, W, H);
		if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);
		for (i = 0; i < INTRO_SCENES.length - 1 && t >= start + INTRO_SCENES[i].ms; i++) start += INTRO_SCENES[i].ms;
		var lt = t - start;
		INTRO_SCENES[i].draw(lt, Math.min(1, lt / INTRO_SCENES[i].ms), now);
		if (i > 0 && lt < 160) { // a white flash on each cut
			ctx.fillStyle = 'rgba(255,255,255,' + (1 - lt / 160) + ')';
			ctx.fillRect(-20, -20, W + 40, H + 40);
		}
		introText('click / Space / Esc to skip', W - 8, 12, 10, 'rgba(255,255,255,0.6)', { align: 'right', stroke: 'rgba(0,0,0,0.6)' });
		ctx.restore();
	}

	// The title screen on every load: the snake slithers round the board behind a big START.
	var TITLE_LOOP = (function () { // clockwise round the board, one cell in from the walls
		var path = [], x, y;
		for (x = 1; x < COLS - 2; x++) path.push({ x: x, y: 1 });
		for (y = 1; y < ROWS - 2; y++) path.push({ x: COLS - 2, y: y });
		for (x = COLS - 2; x > 1; x--) path.push({ x: x, y: ROWS - 2 });
		for (y = ROWS - 2; y > 1; y--) path.push({ x: 1, y: y });
		return path;
	})();
	var TITLE_SNAKE_LEN = 9;
	var TITLE_STEP_MS = 110;

	function showTitle() {
		s = freshState();
		s.mode = 'title';
		s.titleStep = 0;
		s.titleAcc = 0;
		placeTitleSnake();
		hudCache = {};
		setTaunt('So you dare to face me, JoJo?');
		showOverlay(
			'<h2 class="title-name">Snake\'s Bizarre Adventure</h2>' +
			'<p>A snake fight against DIO</p>' +
			'<button class="btn primary btn-start" data-action="title-start">START</button>' +
			'<button class="btn" data-action="intro">&#9654; Play intro</button>' +
			'<p class="small">Press Space or tap START</p>'
		);
		overlay.classList.add('title-screen');
	}

	function placeTitleSnake() {
		var n = TITLE_LOOP.length;
		s.snake = [];
		for (var i = 0; i < TITLE_SNAKE_LEN; i++) {
			var c = TITLE_LOOP[((s.titleStep - i) % n + n) % n];
			s.snake.push({ x: c.x, y: c.y });
		}
		var h = s.snake[0], nx = s.snake[1];
		s.dir = h.x > nx.x ? 'right' : h.x < nx.x ? 'left' : h.y > nx.y ? 'down' : 'up';
	}

	function updateTitle(dt) {
		s.titleAcc += dt;
		while (s.titleAcc >= TITLE_STEP_MS) {
			s.titleAcc -= TITLE_STEP_MS;
			s.titleStep += 1;
			placeTitleSnake();
		}
	}

	function showMenu() {
		s = freshState();
		hudCache = {};
		setTaunt(pick(TAUNTS.start));
		var buttons = Object.keys(DIFFICULTIES).map(function (key, i) {
			return '<button class="btn' + (key === selectedDiff ? ' selected' : '') + '" data-action="diff" data-diff="' + key + '">' +
				(i + 1) + '. ' + DIFFICULTIES[key].label + '</button>';
		}).join('');
		overlay.classList.remove('title-screen');
		showOverlay(
			'<h2>Challenge DIO</h2>' +
			'<p>Choose your mode</p>' +
			'<div class="btn-row">' + buttons + '</div>' +
			'<p class="diff-desc">' + DIFFICULTIES[selectedDiff].desc + '</p>' +
			'<p class="small">Hi-score: ' + hiscores[selectedDiff] + '</p>' +
			'<div class="btn-row"><button class="btn primary" data-action="start">Start!</button>' +
			'<button class="btn" data-action="intro">&#9654; Play intro</button></div>' +
			'<p class="small">Space to start &middot; 1 2 3 to pick a mode</p>'
		);
	}

	function selectDifficulty(key) {
		if (!DIFFICULTIES[key] || s.mode !== 'menu') return;
		selectedDiff = key;
		showMenu();
	}

	function onOverlayClick(e) {
		var btn = e.target.closest('[data-action]');
		if (!btn) {
			if (s.mode === 'paused') primaryAction();
			return;
		}
		switch (btn.getAttribute('data-action')) {
			case 'diff': selectDifficulty(btn.getAttribute('data-diff')); break;
			case 'start': newFight(selectedDiff); break;
			case 'title-start': showMenu(); break;
			case 'intro': startIntro(); break;
			case 'retry': newFight(s.diff); break;
			case 'nextdiff': newFight(nextDifficulty(s.diff)); break;
			case 'menu': selectedDiff = s.diff; showMenu(); break;
			case 'resume': togglePause(); break;
			case 'ending': replayEnding(); break;
		}
	}

	// --------------------------------------------------------------- input

	function queueDir(name) {
		if (s.mode !== 'playing' && s.mode !== 'countdown') return;
		var last = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
		if (name === last || OPPOSITE[name] === last) return;
		if (s.queue.length >= 2) return;
		s.queue.push(name);
		// Snappy turns: if this step is already a third done, take it now
		// instead of waiting out the rest of the tick.
		if (s.mode === 'playing' && s.queue.length === 1 && s.grace <= 0 &&
			!(s.dioStop && s.dioStop.phase === 'freeze') && s.tickAcc >= s.tickMs * TURN_EARLY) {
			s.tickAcc = 0;
			step();
		}
	}

	var KEYMAP = {
		ArrowUp: 'up', KeyW: 'up',
		ArrowDown: 'down', KeyS: 'down',
		ArrowLeft: 'left', KeyA: 'left',
		ArrowRight: 'right', KeyD: 'right'
	};

	function onKeyDown(e) {
		audioCtx();
		var dir = KEYMAP[e.code];
		if (dir) {
			e.preventDefault();
			queueDir(dir);
			return;
		}
		switch (e.code) {
			case 'Space':
				// Space is always start / play again / resume, never whichever
				// overlay button happens to have focus (like the ending video).
				e.preventDefault();
				primaryAction();
				break;
			case 'Enter':
			case 'NumpadEnter':
				// Let Enter activate a focused overlay button normally.
				if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#overlay')) return;
				e.preventDefault();
				primaryAction();
				break;
			case 'KeyP':
			case 'Escape':
				e.preventDefault();
				if (s.mode === 'intro') { endIntro(); break; }
				if (s.mode === 'ending' || s.mode === 'defeatAnim') { primaryAction(); break; }
				togglePause();
				break;
			case 'Digit1': selectDifficulty('easy'); break;
			case 'Digit2': selectDifficulty('medium'); break;
			case 'Digit3': selectDifficulty('hard'); break;
		}
	}

	function bindTouch() {
		var start = null;
		canvas.addEventListener('pointerdown', function () {
			if (s.mode === 'intro') endIntro();
			else if (s.mode === 'ending' || s.mode === 'defeatAnim') primaryAction();
		});
		canvas.addEventListener('touchstart', function (e) {
			audioCtx();
			var t = e.changedTouches[0];
			start = { x: t.clientX, y: t.clientY };
			e.preventDefault();
		}, { passive: false });
		canvas.addEventListener('touchmove', function (e) {
			if (!start) return;
			var t = e.changedTouches[0];
			var dx = t.clientX - start.x, dy = t.clientY - start.y;
			if (Math.max(Math.abs(dx), Math.abs(dy)) > 22) {
				queueDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
				start = { x: t.clientX, y: t.clientY };
			}
			e.preventDefault();
		}, { passive: false });
		canvas.addEventListener('touchend', function () { start = null; });

		// Touch is handled on touchstart: cancelling it is what stops iOS from
		// selecting text, zooming or scrolling when the pad is tapped quickly or
		// held, which would swallow the next taps. Mouse and pen use pointerdown.
		var pad = document.getElementById('dpad');
		pad.addEventListener('touchstart', function (e) {
			e.preventDefault();
			for (var i = 0; i < e.changedTouches.length; i++) {
				var t = e.changedTouches[i];
				var el = document.elementFromPoint(t.clientX, t.clientY) || e.target;
				padPress(el.closest ? el.closest('button') : null);
			}
		}, { passive: false });
		pad.addEventListener('pointerdown', function (e) {
			if (e.pointerType === 'touch') return;
			e.preventDefault();
			padPress(e.target.closest('button'));
		});
		pad.addEventListener('contextmenu', function (e) { e.preventDefault(); });

		function padPress(btn) {
			if (!btn || !pad.contains(btn)) return;
			audioCtx();
			var d = btn.getAttribute('data-dir');
			if (d === 'action') {
				if (s.mode === 'playing' || s.mode === 'countdown' || s.mode === 'paused') togglePause();
				else primaryAction();
			} else {
				queueDir(d);
			}
			btn.classList.add('pressed');
			setTimeout(function () { btn.classList.remove('pressed'); }, 120);
		}
	}

	// ---------------------------------------------------------------- main

	function setupCanvas() {
		var dpr = Math.min(window.devicePixelRatio || 1, 3);
		canvas.width = W * dpr;
		canvas.height = H * dpr;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	}

	function loop(now) {
		var dt = lastFrame ? Math.min(50, now - lastFrame) : 16;
		lastFrame = now;
		update(dt);
		render(now);
		updateHud();
		requestAnimationFrame(loop);
	}

	function init() {
		canvas = document.getElementById('board');
		ctx = canvas.getContext('2d');
		overlay = document.getElementById('overlay');
		['taunt', 'hpFill', 'hpText', 'round', 'timer', 'score', 'hiscore', 'difficulty', 'power', 'status',
			'sfxToggle', 'musicToggle', 'musicStyle', 'musicStatus', 'musicVolume', 'musicVolumeText', 'devToggle', 'devPanel',
			'miniHpFill', 'miniTimer', 'comboMeter', 'comboCount', 'comboFill', 'comboBest', 'hpGhost', 'miniHpGhost', 'roundBanner', 'bannerLabel', 'bannerSub', 'bannerClock', 'clockHand', 'clockRing', 'clockText'].forEach(function (id) {
			els[id] = document.getElementById(id);
		});
		els.portrait = document.getElementById('dioPortrait');

		setupCanvas();
		window.addEventListener('resize', setupCanvas);
		document.addEventListener('keydown', onKeyDown);
		overlay.addEventListener('click', onOverlayClick);
		canvas.addEventListener('click', function () { if (s.mode !== 'playing') primaryAction(); });
		bindTouch();

		els.sfxToggle.addEventListener('change', function () { sfxOn = els.sfxToggle.checked; });
		// Music is on by default, but browsers only allow sound after the visitor
		// interacts with the page, so it starts on the first click, tap or key.
		els.musicToggle.checked = loadMusicPref();
		preloadIntro();
		setMusicVolume(loadVolumePref());
		els.musicVolume.addEventListener('input', function () { setMusicVolume(musicVolume()); });
		els.musicToggle.addEventListener('change', function () {
			saveMusicPref(els.musicToggle.checked);
			updateMusic();
		});
		if (els.musicToggle.checked) {
			setMusicStatus('Music starts when you start playing.');
			var startMusic = function () {
				document.removeEventListener('pointerdown', startMusic, true);
				document.removeEventListener('keydown', startMusic, true);
				if (els.musicToggle.checked) updateMusic();
			};
			document.addEventListener('pointerdown', startMusic, true);
			document.addEventListener('keydown', startMusic, true);
		}
		els.musicStyle.addEventListener('change', updateMusic);
		setDevMode(loadDevPref());
		els.devToggle.addEventListener('change', function () { setDevMode(els.devToggle.checked); });
		els.devPanel.addEventListener('click', function (e) {
			var b = e.target.closest('[data-dev]');
			if (!b) return;
			audioCtx();
			devPreview(b.getAttribute('data-dev'), b.getAttribute('data-diff'));
			b.blur(); // so Space skips the preview instead of pressing the button again
		});

		// Auto-pause when the tab loses focus.
		window.addEventListener('blur', function () {
			if (s.mode === 'playing' || s.mode === 'countdown') togglePause();
		});

		showTitle();
		requestAnimationFrame(loop);
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
	else init();
})();
