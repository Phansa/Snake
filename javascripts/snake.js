// Phansa's Bizarre Adventure: a snake fight against DIO.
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
	var ROUNDS = 3;
	var START_LENGTH = 3;
	var COUNTDOWN_MS = 2100;
	var DIO_WARN_MS = 900;

	var DIFFICULTIES = {
		easy: {
			label: 'Easy',
			desc: 'Slow snake, a gentle DIO. Crashing costs a few seconds.',
			tick: 150, minTick: 100, hp: 25, roundTime: 75,
			attackEvery: 7000, stopChance: 0.2, knives: 1, knifeSpeed: 7, knifeWarn: 1000,
			dioStopMs: 1200, dodge: 0, crashEndsRound: false, crashPenalty: 3,
			knifePenalty: 2, powerEvery: 9000, playerStopMs: 5000
		},
		medium: {
			label: 'Medium',
			desc: 'Faster snake, more knives, and DIO sometimes dodges.',
			tick: 120, minTick: 75, hp: 35, roundTime: 60,
			attackEvery: 5000, stopChance: 0.3, knives: 2, knifeSpeed: 9, knifeWarn: 800,
			dioStopMs: 1600, dodge: 0.2, crashEndsRound: false, crashPenalty: 5,
			knifePenalty: 3, powerEvery: 12000, playerStopMs: 4000
		},
		hard: {
			label: 'Hard',
			desc: 'Fast and brutal. DIO dodges often, and any crash ends the round.',
			tick: 95, minTick: 60, hp: 45, roundTime: 50,
			attackEvery: 3600, stopChance: 0.4, knives: 3, knifeSpeed: 11, knifeWarn: 650,
			dioStopMs: 2000, dodge: 0.35, crashEndsRound: true, crashPenalty: 0,
			knifePenalty: 4, powerEvery: 15000, playerStopMs: 3500
		}
	};

	var TAUNTS = {
		start: ['So you\'ve come to challenge me, DIO?', 'You thought it would be easy? But it was me, DIO!', 'Come closer, if you can.'],
		hit: ['A mere scratch!', 'Impudent snake!', 'You dare touch DIO?!', 'Hmph. Lucky.'],
		knives: ['MUDA MUDA MUDA!', 'Dodge THIS!', 'Knives! How many can you dodge?'],
		stop: ['ZA WARUDO!', 'TOKI WO TOMARE!'],
		dodge: ['Too slow!', 'Useless!', 'Over here, fool.'],
		low: ['How could I, DIO, have been damaged?!', 'Impossible... this cannot be!'],
		roundLost: ['Maybe next time you\'ll actually damage me.', 'Is that all? MUDA!', 'Pathetic.'],
		crash: ['Crashed into yourself? How amusing.', 'The wall wins. Not you.'],
		playerStop: ['What?! You can move in stopped time?!', 'This power... it\'s the same as mine!'],
		win: ['NOOOOO! How could I, DIO, lose?!'],
		lose: ['Maybe next time you\'ll actually damage me.', 'You were never a match for DIO.']
	};

	// ----------------------------------------------------------------- state

	var canvas, ctx, overlay, els = {};
	var dioImg = new Image();
	dioImg.src = 'images/DioSource.png';

	var selectedDiff = 'medium';
	var hiscores = loadHiscores();
	var sfxOn = true;
	var currentSong = '';
	var lastFrame = 0;

	var s = freshState();

	function freshState() {
		return {
			mode: 'menu',          // menu | countdown | playing | paused | roundEnd | victory | defeat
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
			case 'roundEnd': tone(440, 0.18, 'square', 0.06); tone(330, 0.18, 'square', 0.06, null, 0.2); tone(220, 0.4, 'square', 0.06, null, 0.4); break;
			case 'win': [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i === 3 ? 0.5 : 0.14, 'square', 0.06, null, i * 0.13); }); break;
			case 'tick': tone(1800, 0.03, 'square', 0.03); break;
			case 'tock': tone(1300, 0.03, 'square', 0.03); break;
		}
	}

	function playClip(src) {
		if (!sfxOn) return;
		var clip = new Audio(src);
		var widget = musicWidget();
		if (widget) widget.pause();
		var p = clip.play();
		if (p && p.catch) p.catch(function () { /* autoplay blocked */ });
		if (widget) setTimeout(function () { widget.play(); }, 2000);
	}

	// ---------------------------------------------------------------- music

	// Fan uploads on SoundCloud get taken down from time to time, so every song
	// falls back to the next one if it fails to load.
	var TRACKS = {
		'Stardust Crusaders': '743097535', // STAND PROUD, uploaded by Prince Milk
		'Fighting Gold': '590984439',      // Fighting Gold, uploaded by Yuzuki
		'Kpop': '209600639'                // Without U remix, by tacoemoji
	};
	var MUSIC_VOLUME = 40;
	var MUSIC_TIMEOUT_MS = 10000;
	var musicLoadTimer = null;
	var failedSongs = {};

	function musicWidget() {
		var frame = document.getElementById('music');
		if (!frame || !window.SC || !SC.Widget) return null;
		try { return SC.Widget(frame); } catch (e) { return null; }
	}

	function setMusicStatus(text) { els.musicStatus.textContent = text; }

	function stopMusic() {
		var frame = document.getElementById('music');
		if (frame) frame.remove();
		clearTimeout(musicLoadTimer);
		currentSong = '';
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
		loadSong(song, '');
	}

	function loadSong(song, note) {
		stopMusic();
		currentSong = song;
		setMusicStatus((note ? note + ' ' : '') + 'Loading ' + song + '\u2026');
		var iframe = document.createElement('iframe');
		iframe.id = 'music';
		iframe.title = 'Music player';
		iframe.setAttribute('allow', 'autoplay');
		iframe.src = 'https://w.soundcloud.com/player/?url=' +
			encodeURIComponent('https://api.soundcloud.com/tracks/' + TRACKS[song]) +
			'&auto_play=true&hide_related=true&show_comments=false&show_user=false&show_reposts=false&visual=false';
		document.body.appendChild(iframe);

		var widget = musicWidget();
		if (!widget) {
			setMusicStatus('The music player could not start.');
			return;
		}
		var ready = false;
		var mine = function () { return currentSong === song && document.getElementById('music') === iframe; };
		widget.bind(SC.Widget.Events.READY, function () {
			if (!mine()) return;
			ready = true;
			widget.setVolume(MUSIC_VOLUME);
			widget.getCurrentSound(function (sound) {
				if (!sound) songFailed(song);
				else widget.play();
			});
		});
		widget.bind(SC.Widget.Events.PLAY, function () {
			if (mine()) setMusicStatus('Now playing: ' + song);
		});
		widget.bind(SC.Widget.Events.FINISH, function () { // loop
			if (!mine()) return;
			widget.seekTo(0);
			widget.play();
		});
		widget.bind(SC.Widget.Events.ERROR, function () {
			if (mine()) songFailed(song);
		});
		musicLoadTimer = setTimeout(function () {
			if (!ready && mine()) songFailed(song);
		}, MUSIC_TIMEOUT_MS);
	}

	function songFailed(song) {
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
		setTaunt(pick(TAUNTS.start));
		startRound();
	}

	function startRound() {
		var c = s.cfg;
		s.round += 1;
		var r = s.round - 1; // difficulty ramps each round
		s.tickMs = Math.max(c.minTick, Math.round(c.tick * (1 - 0.12 * r)));
		s.attackEvery = c.attackEvery * (1 - 0.15 * r);
		s.knifeCount = c.knives + (r >= 2 ? 1 : 0);
		s.timeLeft = c.roundTime * 1000;
		s.knives = [];
		s.warnings = [];
		s.power = null;
		s.powerTimer = c.powerEvery * 0.6;
		s.attackTimer = s.attackEvery * 0.8 + 1000;
		s.playerStop = 0;
		s.dioStop = null;
		s.dodgeCd = 0;
		resetSnake();
		s.dio = freeCell(6);
		s.countdown = COUNTDOWN_MS;
		s.mode = 'countdown';
		hideOverlay();
		if (r > 0) setTaunt(pick(TAUNTS.start));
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

	function endRound(reason) {
		s.knives = [];
		s.warnings = [];
		s.dioStop = null;
		s.playerStop = 0;
		if (s.round >= ROUNDS) {
			defeat();
			return;
		}
		s.mode = 'roundEnd';
		setTaunt(pick(reason === 'crash' ? TAUNTS.crash : TAUNTS.roundLost));
		sfx('roundEnd'); // "Mada mada" is saved for losing the whole fight
		showOverlay(
			'<h2>' + (reason === 'crash' ? 'You crashed!' : 'Time\'s up!') + '</h2>' +
			'<p class="big">DIO has <b>' + s.dioHp + '</b> / ' + s.dioMaxHp + ' HP left.</p>' +
			'<p>Round ' + (s.round + 1) + ' of ' + ROUNDS + ' is faster and nastier.</p>' +
			'<div class="btn-row"><button class="btn primary" data-action="next">Round ' + (s.round + 1) + '</button></div>' +
			'<p class="small">Press Space or tap to continue.</p>'
		);
	}

	function defeat() {
		s.mode = 'defeat';
		var isNew = saveHiscore();
		setTaunt(pick(TAUNTS.lose));
		playClip('sounds/GenjiMadaMada.ogg');
		showOverlay(
			'<h2>DIO wins</h2>' +
			'<p class="big">DIO survived with <b>' + s.dioHp + '</b> / ' + s.dioMaxHp + ' HP.</p>' +
			'<p>Score: <b>' + s.score + '</b>' + (isNew ? ' &mdash; new ' + s.cfg.label + ' hi-score!' : '') + '</p>' +
			'<div class="btn-row">' +
			'<button class="btn primary" data-action="retry">Try again</button>' +
			'<button class="btn" data-action="menu">Change mode</button></div>'
		);
	}

	function victory() {
		s.mode = 'victory';
		var bonus = Math.ceil(Math.max(0, s.timeLeft) / 1000) * 5 + (ROUNDS - s.round) * 100;
		s.score += bonus;
		var isNew = saveHiscore();
		s.knives = [];
		s.warnings = [];
		s.dioStop = null;
		burst(s.dio.x, s.dio.y, '#ffd400', 60);
		s.shake = 14;
		setTaunt(pick(TAUNTS.win));
		sfx('win');
		showOverlay(
			'<h2>You defeated DIO!</h2>' +
			'<p class="big">Finished in round ' + s.round + ' on ' + s.cfg.label + '.</p>' +
			'<p>Score: <b>' + s.score + '</b> (includes +' + bonus + ' speed bonus)' +
			(isNew ? '<br>New ' + s.cfg.label + ' hi-score!' : '') + '</p>' +
			'<div class="btn-row">' +
			'<button class="btn primary" data-action="video">See how the fight ends</button>' +
			'<button class="btn" data-action="retry">Play again</button>' +
			'<button class="btn" data-action="menu">Change mode</button></div>'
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
			case 'menu': newFight(selectedDiff); break;
			case 'roundEnd': startRound(); break;
			case 'victory':
			case 'defeat': newFight(s.diff); break;
			case 'paused': togglePause(); break;
		}
	}

	// --------------------------------------------------------------- update

	function update(dt) {
		updateEffects(dt);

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
				endRound('time');
				return;
			}
		}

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

		if (!worldFrozen) {
			updateWarnings(dt);
			moveKnives(dt);
			s.dodgeCd -= dt;
			if (!s.dioStop) {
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
	}

	function step() {
		if (s.queue.length) s.dir = s.queue.shift();
		var h = head();
		var d = DIRS[s.dir];
		var nx = h.x + d.x, ny = h.y + d.y;

		if (!inBoard(nx, ny)) { crash(); return; }
		var checkLen = s.grow > 0 ? s.snake.length : s.snake.length - 1;
		for (var i = 0; i < checkLen; i++) {
			if (s.snake[i].x === nx && s.snake[i].y === ny) { crash(); return; }
		}

		s.snake.unshift({ x: nx, y: ny });
		if (s.grow > 0) s.grow -= 1; else s.snake.pop();

		if (s.power && s.power.x === nx && s.power.y === ny) pickupPower();
		if (nx === s.dio.x && ny === s.dio.y) hitDio();
		else maybeDodge();
	}

	function crash() {
		sfx('hurt');
		s.shake = 10;
		s.flash = { color: 'rgba(255,0,0,0.35)', life: 250, max: 250 };
		var h = head();
		burst(h.x, h.y, '#2ecc40', 18);
		if (s.cfg.crashEndsRound) {
			endRound('crash');
			return;
		}
		s.timeLeft -= s.cfg.crashPenalty * 1000;
		floatText(h.x * CELL + CELL / 2, h.y * CELL, '-' + s.cfg.crashPenalty + 's', '#ff5050', 20, 900);
		setTaunt(pick(TAUNTS.crash));
		resetSnake();
		s.grace = 600;
	}

	function hitDio() {
		var dmg = hitPower();
		s.dioHp = Math.max(0, s.dioHp - dmg);
		s.score += dmg * 10;
		s.grow += 1;
		var px = s.dio.x * CELL + CELL / 2, py = s.dio.y * CELL;
		burst(s.dio.x, s.dio.y, s.playerStop > 0 ? '#c77dff' : '#4da3ff', 14 + dmg * 4);
		floatText(px, py, '-' + dmg, '#ff5050', 18 + dmg * 2, 800);
		if (s.playerStop > 0) floatText(px, py - 20, 'ORA!', '#c77dff', 18, 700);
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

			if (s.playerStop > 0) { // in your own stopped time, you smash knives
				s.score += 5;
				sfx('deflect');
				burst(cx, cy, '#ddd', 8);
				floatText(cx * CELL + CELL / 2, cy * CELL, '+5', '#c77dff', 16, 600);
				continue;
			}
			if (s.grace > 0) continue;

			if (seg === 0) {
				var lost = Math.min(2, s.snake.length - 2);
				if (lost > 0) s.snake.length -= lost;
				s.timeLeft -= s.cfg.knifePenalty * 1000;
				sfx('hurt');
				s.shake = 8;
				s.flash = { color: 'rgba(255,0,0,0.3)', life: 200, max: 200 };
				burst(cx, cy, '#ff5050', 14);
				floatText(cx * CELL + CELL / 2, cy * CELL, '-' + s.cfg.knifePenalty + 's', '#ff5050', 20, 900);
			} else {
				var cut = s.snake.length - seg;
				s.snake.length = Math.max(seg, 2);
				s.grow = 0;
				sfx('cut');
				s.shake = 5;
				burst(cx, cy, '#2ecc40', 10);
				floatText(cx * CELL + CELL / 2, cy * CELL, 'Cut! -' + cut, '#ff9f40', 16, 800);
			}
		}
	}

	function startDioStop() {
		s.dioStop = { phase: 'warn', t: DIO_WARN_MS, max: DIO_WARN_MS };
		setTaunt(pick(TAUNTS.stop));
		sfx('zawarudo');
	}

	function beginDioFreeze() {
		var ms = s.cfg.dioStopMs * (1 + 0.15 * (s.round - 1));
		s.dioStop = { phase: 'freeze', t: ms, max: ms };
		teleportDio(6);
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
			s.knives.push(k);
			count -= 1;
		}
		s.shake = 6;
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

		if (s.mode !== 'menu') {
			drawWarnings(now);
			drawPower(now);
			drawAfterimages();
			drawDio(now);
			drawSnake(now);
			drawKnives();
		}
		drawParticles();
		ctx.restore();

		drawTimeStopOverlays(now);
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
			drawDioSprite(a.x, a.y, 0.5 * a.life / a.max);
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
	}

	function drawSnake(now) {
		if (s.grace > 0 && Math.floor(now / 90) % 2 === 0) return;
		var n = s.snake.length;
		var stopped = s.playerStop > 0;
		for (var i = n - 1; i >= 0; i--) {
			var seg = s.snake[i];
			var t = n > 1 ? i / (n - 1) : 0;
			var light = Math.round(55 - t * 25);
			ctx.fillStyle = stopped ? 'hsl(275, 90%, ' + (light + 10) + '%)' : 'hsl(130, 70%, ' + light + '%)';
			var pad = i === 0 ? 1 : 2;
			roundRect(seg.x * CELL + pad, seg.y * CELL + pad, CELL - pad * 2, CELL - pad * 2, 5);
			ctx.fill();
		}
		// Eyes, plus the original red edge on the side the snake is facing.
		var h = s.snake[0];
		var d = DIRS[s.dir];
		var cx = h.x * CELL + CELL / 2, cy = h.y * CELL + CELL / 2;
		ctx.fillStyle = '#ff2020';
		if (d.x) ctx.fillRect(cx + d.x * (CELL / 2 - 2) - 1, h.y * CELL + 2, 3, CELL - 4);
		else ctx.fillRect(h.x * CELL + 2, cy + d.y * (CELL / 2 - 2) - 1, CELL - 4, 3);
		ctx.fillStyle = '#fff';
		var ex = d.y ? 4 : 0, ey = d.x ? 4 : 0;
		ctx.beginPath();
		ctx.arc(cx + d.x * 3 - ex, cy + d.y * 3 - ey, 2.3, 0, Math.PI * 2);
		ctx.arc(cx + d.x * 3 + ex, cy + d.y * 3 + ey, 2.3, 0, Math.PI * 2);
		ctx.fill();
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
		ctx.fillText('Round ' + s.round + ' of ' + ROUNDS, W / 2, H / 2 - 50);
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

	function portraitHit() {
		var p = els.portrait;
		p.classList.remove('hit');
		void p.offsetWidth; // restart the animation
		p.classList.add('hit');
	}

	function updateBanner(inFight) {
		var label, sub, cls = 'round-banner';
		if (!inFight) {
			label = 'Choose a mode';
			sub = '';
		} else if (s.mode === 'victory') {
			label = 'DIO defeated!';
			sub = 'Won in round ' + s.round + ' of ' + ROUNDS + ' on ' + s.cfg.label;
			cls += ' won';
		} else if (s.mode === 'defeat') {
			label = 'DIO wins';
			sub = 'All ' + ROUNDS + ' rounds used on ' + s.cfg.label;
		} else {
			label = s.round === ROUNDS ? 'Final round' : 'Round ' + s.round + ' of ' + ROUNDS;
			if (s.round === ROUNDS) cls += ' final';
			sub = s.mode === 'paused' ? 'Paused' :
				s.mode === 'roundEnd' ? 'Round ' + s.round + ' over \u2014 get ready for round ' + (s.round + 1) :
				s.mode === 'countdown' ? 'Get ready\u2026' : s.cfg.label + ' mode';
		}
		var pips = '';
		if (inFight) {
			for (var i = 1; i <= ROUNDS; i++) {
				pips += '<i class="' + (i < s.round ? 'done' : i === s.round ? 'now' : '') + '"></i>';
			}
		}
		var key = label + '|' + sub + '|' + pips + '|' + cls;
		if (hudCache.banner === key) return;
		var roundChanged = hudCache.bannerRound !== s.round;
		hudCache.banner = key;
		hudCache.bannerRound = s.round;
		els.bannerLabel.textContent = label;
		els.bannerSub.textContent = sub;
		els.bannerPips.innerHTML = pips;
		els.bannerClock.hidden = !inFight;
		els.roundBanner.className = cls;
		if (roundChanged && inFight) { // replay the pop when a new round starts
			void els.roundBanner.offsetWidth;
			els.roundBanner.classList.add('pop');
		}
	}

	// Banner clock: a second hand that ticks once per second, a ring that empties
	// as the round runs down, and colours for urgent time and both time stops.
	var CLOCK_RING = 2 * Math.PI * 17;
	function updateClock(inFight) {
		if (!inFight) return;
		var total = s.cfg.roundTime * 1000;
		var left = Math.max(0, Math.min(total, s.timeLeft));
		var secsLeft = Math.ceil(left / 1000);
		var elapsed = Math.floor((total - left) / 1000);
		var state = s.playerStop > 0 ? 'you' : (s.dioStop && s.dioStop.phase === 'freeze') ? 'dio' :
			(secsLeft <= 10 && s.mode === 'playing') ? 'urgent' : '';
		var label = state === 'you' ? secsLeft + 's \u2014 time stopped' :
			state === 'dio' ? secsLeft + 's \u2014 ZA WARUDO' : secsLeft + 's left';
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

	function updateHud() {
		var inFight = s.mode !== 'menu';
		var pct = inFight ? s.dioHp / s.dioMaxHp : 1;
		var w = Math.round(pct * 100) + '%';
		if (hudCache.hpw !== w) { hudCache.hpw = w; els.hpFill.style.width = w; els.miniHpFill.style.width = w; }
		var cls = 'hp-fill' + (pct <= 0.35 ? ' low' : pct <= 0.65 ? ' mid' : '');
		if (hudCache.hpc !== cls) { hudCache.hpc = cls; els.hpFill.className = cls; els.miniHpFill.className = cls; }
		els.portrait.classList.toggle('low', inFight && pct <= 0.35);
		setText(els.hpText, 'hp', inFight ? s.dioHp + ' / ' + s.dioMaxHp + ' HP' : 'Full health');
		setText(els.round, 'round', inFight ? s.round + ' / ' + ROUNDS : '–');
		updateBanner(inFight);
		updateClock(inFight);
		var secs = inFight ? Math.ceil(Math.max(0, s.timeLeft) / 1000) : 0;
		setText(els.timer, 'timer', inFight ? String(secs) : '–');
		els.timer.classList.toggle('urgent', inFight && secs <= 10);
		setText(els.miniTimer, 'mtimer', inFight ? secs + 's' : '–');
		els.miniTimer.classList.toggle('urgent', inFight && secs <= 10);
		setText(els.miniRound, 'mround', inFight ? 'R' + s.round + '/' + ROUNDS : '');
		setText(els.score, 'score', String(s.score));
		var diff = inFight ? s.diff : selectedDiff;
		setText(els.hiscore, 'hi', String(hiscores[diff]));
		setText(els.difficulty, 'diff', DIFFICULTIES[diff].label);
		setText(els.power, 'pow', inFight && s.snake.length ? hitPower() + ' dmg' : '–');

		var status = '';
		if (s.playerStop > 0) status += '<span class="tag you">Your time stop</span>';
		if (s.dioStop) status += '<span class="tag dio">ZA WARUDO</span>';
		if (hudCache.status !== status) { hudCache.status = status; els.status.innerHTML = status; }

		var border = s.dioStop && s.dioStop.phase === 'freeze' ? '#ffd400' : s.playerStop > 0 ? '#8a2be2' : s.borderColor;
		if (hudCache.border !== border) { hudCache.border = border; canvas.style.borderColor = border; }
	}

	// -------------------------------------------------------------- overlay

	function showOverlay(html) {
		overlay.innerHTML = html;
		overlay.hidden = false;
		var first = overlay.querySelector('.btn.primary');
		if (first && !matchMedia('(hover: none)').matches) first.focus({ preventScroll: true });
	}

	function hideOverlay() {
		overlay.hidden = true;
		overlay.innerHTML = '';
	}

	function showMenu() {
		s = freshState();
		hudCache = {};
		setTaunt(pick(TAUNTS.start));
		var buttons = Object.keys(DIFFICULTIES).map(function (key, i) {
			return '<button class="btn' + (key === selectedDiff ? ' selected' : '') + '" data-action="diff" data-diff="' + key + '">' +
				(i + 1) + '. ' + DIFFICULTIES[key].label + '</button>';
		}).join('');
		showOverlay(
			'<h2>Challenge DIO</h2>' +
			'<p>Choose your mode</p>' +
			'<div class="btn-row">' + buttons + '</div>' +
			'<p class="diff-desc">' + DIFFICULTIES[selectedDiff].desc + '</p>' +
			'<p class="small">Hi-score: ' + hiscores[selectedDiff] + '</p>' +
			'<div class="btn-row"><button class="btn primary" data-action="start">Start!</button></div>' +
			'<p class="small">Space to start &middot; 1 2 3 to pick a mode</p>'
		);
	}

	function selectDifficulty(key) {
		if (!DIFFICULTIES[key] || s.mode !== 'menu') return;
		selectedDiff = key;
		showMenu();
	}

	function openVideo() {
		els.videoSlot.innerHTML = '<iframe src="https://www.youtube.com/embed/iwXd_MqYQGk?autoplay=1" ' +
			'allow="autoplay; encrypted-media" allowfullscreen title="How the fight ends"></iframe>';
		els.videoModal.hidden = false;
		var widget = musicWidget();
		if (widget) widget.pause();
	}

	function closeVideo() {
		els.videoModal.hidden = true;
		els.videoSlot.innerHTML = '';
	}

	function onOverlayClick(e) {
		var btn = e.target.closest('[data-action]');
		if (!btn) {
			if (s.mode === 'roundEnd' || s.mode === 'paused') primaryAction();
			return;
		}
		switch (btn.getAttribute('data-action')) {
			case 'diff': selectDifficulty(btn.getAttribute('data-diff')); break;
			case 'start': newFight(selectedDiff); break;
			case 'next': startRound(); break;
			case 'retry': newFight(s.diff); break;
			case 'menu': selectedDiff = s.diff; showMenu(); break;
			case 'resume': togglePause(); break;
			case 'video': openVideo(); break;
		}
	}

	// --------------------------------------------------------------- input

	function queueDir(name) {
		if (s.mode !== 'playing' && s.mode !== 'countdown') return;
		var last = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
		if (name === last || OPPOSITE[name] === last) return;
		if (s.queue.length < 2) s.queue.push(name);
	}

	var KEYMAP = {
		ArrowUp: 'up', KeyW: 'up',
		ArrowDown: 'down', KeyS: 'down',
		ArrowLeft: 'left', KeyA: 'left',
		ArrowRight: 'right', KeyD: 'right'
	};

	function onKeyDown(e) {
		audioCtx();
		if (!els.videoModal.hidden) {
			if (e.code === 'Escape') closeVideo();
			return;
		}
		var dir = KEYMAP[e.code];
		if (dir) {
			e.preventDefault();
			queueDir(dir);
			return;
		}
		switch (e.code) {
			case 'Space':
			case 'Enter':
			case 'NumpadEnter':
				// Let Enter/Space activate a focused overlay button normally.
				if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#overlay')) return;
				e.preventDefault();
				primaryAction();
				break;
			case 'KeyP':
			case 'Escape':
				e.preventDefault();
				togglePause();
				break;
			case 'Digit1': selectDifficulty('easy'); break;
			case 'Digit2': selectDifficulty('medium'); break;
			case 'Digit3': selectDifficulty('hard'); break;
		}
	}

	function bindTouch() {
		var start = null;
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

		document.getElementById('dpad').addEventListener('pointerdown', function (e) {
			var btn = e.target.closest('button');
			if (!btn) return;
			e.preventDefault();
			audioCtx();
			var d = btn.getAttribute('data-dir');
			if (d === 'action') {
				if (s.mode === 'playing' || s.mode === 'countdown' || s.mode === 'paused') togglePause();
				else primaryAction();
			} else {
				queueDir(d);
			}
		});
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
			'sfxToggle', 'musicToggle', 'musicStyle', 'musicStatus', 'videoModal', 'videoSlot',
			'miniHpFill', 'miniTimer', 'miniRound', 'roundBanner', 'bannerLabel', 'bannerPips', 'bannerSub', 'bannerClock', 'clockHand', 'clockRing', 'clockText'].forEach(function (id) {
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
		els.musicToggle.addEventListener('change', updateMusic);
		els.musicStyle.addEventListener('change', updateMusic);
		document.getElementById('closeVideo').addEventListener('click', closeVideo);
		els.videoModal.addEventListener('click', function (e) { if (e.target === els.videoModal) closeVideo(); });

		// Auto-pause when the tab loses focus.
		window.addEventListener('blur', function () {
			if (s.mode === 'playing' || s.mode === 'countdown') togglePause();
		});

		showMenu();
		requestAnimationFrame(loop);
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
	else init();
})();
