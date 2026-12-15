// Integration tests: load the real page in headless Chromium and play the game.
// Run with `npm test`.
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const playwright = require('playwright');
// BROWSER=webkit npm test runs the suite in Safari's engine (default: chromium).
const browserType = playwright[process.env.BROWSER || 'chromium'];
const server = require('./server');

// snake.js keeps its state inside a closure. Each test page gets a copy with a
// small hook added just before init(), so the tests can read the state and call
// the game's own functions.
const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'javascripts', 'snake.js'), 'utf8');
const HOOK = '\twindow.__game = { s: function () { return s; }, step: step, update: update, newFight: newFight,' +
	' startRoller: startRoller, rollerImpact: rollerImpact, introLength: introLength, showMenu: showMenu, render: render, FIGHT_MS: FIGHT_MS };\n';
const ANCHOR = '\tfunction init() {';
assert.ok(SOURCE.includes(ANCHOR), 'snake.js no longer has the init() anchor the tests hook into');
const HOOKED = SOURCE.replace(ANCHOR, HOOK + ANCHOR);

let browser, site;

before(async () => {
	site = await server.start();
	browser = await browserType.launch();
});

after(async () => {
	if (browser) await browser.close();
	if (site) await site.close();
});

// Opens the game with a frozen fake clock, music off and no outside network.
// A stand-in for SoundCloud's widget API: records what the game asks each
// player to do, and lets a test decide when a player becomes ready.
const FAKE_SOUNDCLOUD = `
window.__sc = { players: [] };
var SC = window.SC = { Widget: function (frame) {
	if (frame.__fake) return frame.__fake;
	var p = { src: frame.src, on: {}, calls: [], paused: true,
		bind: function (e, fn) { this.on[e] = fn; return this; },
		setVolume: function () {}, getCurrentSound: function (cb) { cb({ id: 1 }); },
		isPaused: function (cb) { cb(this.paused); },
		play: function () { this.calls.push('play'); this.paused = false; },
		seekTo: function (ms) { this.calls.push('seekTo:' + ms); },
		ready: function () { if (this.on.ready) this.on.ready(); },
		finish: function () { if (this.on.finish) this.on.finish(); } };
	window.__sc.players.push(p);
	return (frame.__fake = p);
} };
SC.Widget.Events = { READY: 'ready', PLAY: 'play', FINISH: 'finish', ERROR: 'error' };
`;

async function openGame(t, contextOptions, opts) {
	const context = await browser.newContext(contextOptions);
	t.after(() => context.close());
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	await context.route('**/*', (route) => {
		const url = route.request().url();
		if (!url.startsWith(site.url)) return route.abort();
		if (/\/javascripts\/snake\.js(\?|$)/.test(url)) {
			return route.fulfill({ contentType: 'text/javascript', body: HOOKED });
		}
		if (opts && opts.fakeSoundCloud && /\/javascripts\/soundcloudapi\.js(\?|$)/.test(url)) {
			return route.fulfill({ contentType: 'text/javascript', body: FAKE_SOUNDCLOUD });
		}
		return route.continue();
	});
	await page.addInitScript(() => { try { localStorage.setItem('phansaSnakeMusic', 'off'); } catch (e) { /* ignore */ } });
	await page.clock.install();
	await page.goto(site.url);
	await page.waitForFunction(() => window.__game);
	// Every load opens on the title screen; most tests start from the mode menu.
	if (!(opts && opts.title)) await page.evaluate(() => window.__game.showMenu());
	return { page, errors };
}

// Starts a fight and skips the countdown. DIO's attacks, dodges, power-ups and
// Road Rollers are switched off so each test controls exactly what happens.
function fight(page, diff) {
	return page.evaluate((diff) => {
		const G = window.__game;
		G.newFight(diff);
		const s = G.s();
		s.mode = 'playing';
		s.attackTimer = 1e9;
		s.powerTimer = 1e9;
		s.starTimer = 1e9;
		s.dodgeCd = 1e9;
		s.rollerMarks = [];
		s.grace = 0;
		return { timeLeft: s.timeLeft, hp: s.dioHp };
	}, diff);
}

test('page loads with the title, version badge and menu', async (t) => {
	const { page, errors } = await openGame(t);
	assert.match(await page.title(), /Snake's Bizarre Adventure/);
	const badge = (await page.textContent('.version-badge')).trim();
	assert.match(badge, /^v\d+\.\d+\.\d+$/);
	const scriptSrc = await page.getAttribute('script[src^="javascripts/snake.js"]', 'src');
	assert.equal(scriptSrc.split('?v=')[1], badge.slice(1), 'version badge and ?v= cache buster should match');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'menu');
	assert.ok(await page.isVisible('#overlay [data-action="start"]'));
	assert.deepEqual(errors, []);
});

test('every load opens on the title screen with the snake, and START goes to the menu', async (t) => {
	const { page, errors } = await openGame(t, undefined, { title: true });
	const title = await page.evaluate(() => { const s = window.__game.s(); return { mode: s.mode, len: s.snake.length, head: s.snake[0] }; });
	assert.equal(title.mode, 'title');
	assert.equal(title.len, 9);
	assert.ok(await page.isVisible('#overlay [data-action="title-start"]'));
	assert.equal((await page.textContent('#overlay [data-action="title-start"]')).trim(), 'START');
	await page.clock.runFor(1000); // the snake slithers along
	const moved = await page.evaluate(() => window.__game.s().snake[0]);
	assert.notDeepEqual(moved, title.head);
	await page.locator('#overlay [data-action="title-start"]').dispatchEvent('click'); // it pulses, so skip the stability wait
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'menu');
	await page.reload();
	await page.waitForFunction(() => window.__game);
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'title', 'the title shows again on the next visit');
	await page.keyboard.press('Space');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'menu', 'Space also goes to the menu');
	assert.deepEqual(errors, []);
});

test('Space starts a fight, and the countdown leads into play', async (t) => {
	const { page, errors } = await openGame(t);
	await page.keyboard.press('Space');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'countdown');
	await page.clock.runFor(2600);
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'playing');
	assert.deepEqual(errors, []);
});

test('arrow keys turn the snake', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'medium');
	await page.keyboard.press('ArrowUp');
	const r = await page.evaluate(() => {
		const G = window.__game, s = G.s();
		const before = { x: s.snake[0].x, y: s.snake[0].y };
		G.step();
		return { before, after: s.snake[0], dir: s.dir };
	});
	assert.equal(r.dir, 'up');
	assert.equal(r.after.x, r.before.x);
	assert.equal(r.after.y, r.before.y - 1);
});

test('hitting DIO deals damage and builds a combo capped at +2', async (t) => {
	const { page } = await openGame(t);
	const start = await fight(page, 'medium');
	const hits = await page.evaluate(() => {
		const G = window.__game, s = G.s(), out = [];
		for (let i = 0; i < 4; i++) {
			const h = s.snake[0];
			s.dio = { x: h.x + 1, y: h.y };
			const hp = s.dioHp;
			G.step();
			out.push({ dmg: hp - s.dioHp, combo: s.combo });
		}
		return { out, best: s.bestCombo };
	});
	assert.deepEqual(hits.out.map((h) => h.combo), [1, 2, 3, 4]);
	assert.deepEqual(hits.out.map((h) => h.dmg), [1, 2, 3, 3]);
	assert.equal(hits.best, 4);
	assert.ok(start.hp > 0);
});

test('crashing into a wall costs time and breaks the combo', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'hard');
	const r = await page.evaluate(() => {
		const G = window.__game, s = G.s();
		s.snake = [{ x: 19, y: 10 }, { x: 18, y: 10 }, { x: 17, y: 10 }];
		s.dir = 'right';
		s.combo = 3;
		s.comboT = 2000;
		const t0 = s.timeLeft;
		G.step();
		return { lost: t0 - s.timeLeft, combo: s.combo, penalty: s.cfg.crashPenalty };
	});
	assert.equal(r.lost, r.penalty * 1000);
	assert.equal(r.combo, 0);
});

// Runs a Road Roller with the safe lane at columns `safe` and `safe + 1`.
function roller(page, opts) {
	return page.evaluate((o) => {
		const G = window.__game, s = G.s();
		s.snake = o.snake;
		if (o.timeLeft) s.timeLeft = o.timeLeft;
		s.playerStop = o.playerStop || 0;
		s.invuln = o.invuln || 0;
		s.combo = 2;
		s.comboT = 2000;
		G.startRoller();
		s.roller.safe = o.safe;
		const t0 = s.timeLeft;
		G.rollerImpact();
		return { delta: s.timeLeft - t0, length: s.snake.length, combo: s.combo };
	}, opts);
}

const VERTICAL_AT = (x) => [{ x, y: 5 }, { x, y: 6 }, { x, y: 7 }, { x, y: 8 }];

test('Road Roller on the head costs 40s on Hard and halves the snake', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'hard');
	const r = await roller(page, { snake: VERTICAL_AT(10), safe: 0 });
	assert.equal(r.delta, -40000);
	assert.equal(r.length, 2);
	assert.equal(r.combo, 0);
});

test('Road Roller penalty is 20s on Easy and 30s on Medium', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'easy');
	assert.equal((await roller(page, { snake: VERTICAL_AT(10), safe: 0 })).delta, -20000);
	await fight(page, 'medium');
	assert.equal((await roller(page, { snake: VERTICAL_AT(10), safe: 0 })).delta, -30000);
});

test('Road Roller on the tail only cuts the tail, with no time lost', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'hard');
	const snake = [{ x: 1, y: 5 }, { x: 2, y: 5 }, { x: 3, y: 5 }, { x: 4, y: 5 }];
	const r = await roller(page, { snake, safe: 0 });
	assert.equal(r.delta, 0);
	assert.equal(r.length, 2);
	assert.equal(r.combo, 0);
});

test('your time stop and star power make you immune to the Road Roller', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'hard');
	const stopped = await roller(page, { snake: VERTICAL_AT(10), safe: 0, playerStop: 2000 });
	assert.deepEqual({ delta: stopped.delta, length: stopped.length }, { delta: 0, length: 4 });
	const star = await roller(page, { snake: VERTICAL_AT(10), safe: 0, invuln: 1500 });
	assert.deepEqual({ delta: star.delta, length: star.length }, { delta: 0, length: 4 });
});

test('dodging a Road Roller in the last minute gives +20s, earlier gives nothing', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'hard');
	const early = await roller(page, { snake: VERTICAL_AT(0), safe: 0, timeLeft: 120000 });
	assert.equal(early.delta, 0);
	const late = await roller(page, { snake: VERTICAL_AT(0), safe: 0, timeLeft: 50000 });
	assert.equal(late.delta, 20000);
});

test('exactly three Road Rollers drop in a full fight, at least 10s apart', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'hard');
	const r = await page.evaluate(() => {
		const G = window.__game;
		G.newFight('hard');
		const st = G.s();
		st.mode = 'playing';
		st.snake = [{ x: 5, y: 10 }, { x: 5, y: 11 }, { x: 5, y: 12 }];
		const drops = [];
		let had = false;
		for (let i = 0; i < 4000 && st.mode === 'playing'; i++) {
			// Keep everything else quiet: no knives, no moves, DIO never dies.
			st.attackTimer = 1e9; st.powerTimer = 1e9; st.starTimer = 1e9;
			st.tickMs = 1e9; st.dioStop = null; st.dioHp = st.dioMaxHp;
			G.update(50);
			if (st.roller && !had) { drops.push(G.FIGHT_MS - st.timeLeft); st.roller.safe = 4; }
			had = !!st.roller;
		}
		return { drops, mode: st.mode };
	});
	assert.equal(r.drops.length, 3, 'drops at ' + r.drops.join(', '));
	for (let i = 1; i < r.drops.length; i++) assert.ok(r.drops[i] - r.drops[i - 1] >= 10000);
	assert.equal(r.mode, 'defeatAnim', 'the clock should run out with DIO at full health');
});

test('the star power-up hits DIO, adds 1s and gives invincibility', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'medium');
	const r = await page.evaluate(() => {
		const G = window.__game, s = G.s();
		s.snake = [{ x: 18, y: 10 }, { x: 17, y: 10 }, { x: 16, y: 10 }];
		s.dir = 'right';
		s.dio = { x: 2, y: 2 };
		s.star = { x: 19, y: 10, ttl: 8000, max: 8000 };
		const hp = s.dioHp, t0 = s.timeLeft;
		G.step(); // onto the star
		const afterStar = { dmg: hp - s.dioHp, time: s.timeLeft - t0, invuln: s.invuln, star: s.star };
		G.step(); // through the right wall: wraps instead of crashing
		return { afterStar, head: s.snake[0], time: s.timeLeft - t0 };
	});
	assert.equal(r.afterStar.dmg, 1);
	assert.equal(r.afterStar.time, 1000);
	assert.equal(r.afterStar.invuln, 2000);
	assert.equal(r.afterStar.star, null);
	assert.deepEqual(r.head, { x: 0, y: 10 });
	assert.equal(r.time, 1000, 'wrapping through a wall while invincible costs no time');
});

test('phases advance on DIO\'s health and Hard knives scale 2, 4, 6', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'hard');
	const r = await page.evaluate(() => {
		const G = window.__game, s = G.s(), out = [{ stage: s.stage, knives: s.knifeCount }];
		s.dioHp = 26; G.update(16); out.push({ stage: s.stage, knives: s.knifeCount });
		s.dioHp = 13; G.update(16); out.push({ stage: s.stage, knives: s.knifeCount });
		return out;
	});
	assert.deepEqual(r, [{ stage: 1, knives: 2 }, { stage: 2, knives: 4 }, { stage: 3, knives: 6 }]);
});

test('phases also advance each minute of the fight clock', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'hard');
	const r = await page.evaluate(() => {
		const G = window.__game, s = G.s();
		s.timeLeft = G.FIGHT_MS - 61000; G.update(16);
		const two = s.stage;
		s.timeLeft = G.FIGHT_MS - 121000; G.update(16);
		return [two, s.stage];
	});
	assert.deepEqual(r, [2, 3]);
});

test('winning plays the ending, then the victory card; Space plays again', async (t) => {
	const { page, errors } = await openGame(t);
	await fight(page, 'easy');
	await page.evaluate(() => {
		const G = window.__game, s = G.s();
		s.dioHp = 1;
		s.dio = { x: s.snake[0].x + 1, y: s.snake[0].y };
		G.step();
	});
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'ending');
	assert.equal(await page.isVisible('#overlay'), false, 'the ending plays on the board, with no overlay');
	await page.keyboard.press('Space'); // skip
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'victory');
	assert.ok(await page.isVisible('#overlay [data-action="retry"]'));
	assert.equal(await page.locator('iframe[src*="youtube"]').count(), 0, 'no YouTube video anywhere');
	await page.keyboard.press('Space');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'countdown');
	assert.deepEqual(errors, []);
});

test('the ending plays all the way through to the victory card, and can be replayed', async (t) => {
	const { page, errors } = await openGame(t);
	await fight(page, 'hard');
	const r = await page.evaluate(() => {
		const G = window.__game, s = G.s();
		s.dioHp = 1;
		s.dio = { x: s.snake[0].x + 1, y: s.snake[0].y };
		G.step();
		let frames = 0;
		while (G.s().mode === 'ending' && frames < 1000) { G.update(50); G.render(performance.now()); frames++; }
		return { mode: G.s().mode, seconds: frames * 0.05 };
	});
	assert.equal(r.mode, 'victory');
	assert.ok(r.seconds > 15 && r.seconds < 30, 'ending lasted ' + r.seconds + 's');
	await page.clock.runFor(100); // let a frame draw (WebKit's test driver waits for one)
	await page.locator('#overlay [data-action="ending"]').dispatchEvent('click');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'ending', 'Watch ending replays it');
	await page.keyboard.press('Escape');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'victory', 'Esc skips it');
	assert.deepEqual(errors, []);
});

test('running out of time plays the "still a snake" gag, then the defeat card', async (t) => {
	const { page, errors } = await openGame(t);
	await fight(page, 'medium');
	await page.evaluate(() => {
		const G = window.__game, s = G.s();
		s.timeLeft = 10;
		G.update(16);
	});
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'defeatAnim');
	await page.evaluate(() => {
		const G = window.__game;
		for (let i = 0; i < 100 && G.s().mode === 'defeatAnim'; i++) { G.update(50); G.render(performance.now()); }
	});
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'defeat');
	assert.ok(await page.isVisible('#overlay .dio-quote'));
	await page.keyboard.press('Space');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'countdown');
	assert.deepEqual(errors, []);
});

test('Space skips the defeat gag straight to the card', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'medium');
	await page.evaluate(() => { const G = window.__game; G.s().timeLeft = 10; G.update(16); });
	await page.keyboard.press('Space');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'defeat');
});

test('Escape pauses and resumes the fight', async (t) => {
	const { page } = await openGame(t);
	await fight(page, 'medium');
	await page.keyboard.press('Escape');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'paused');
	await page.keyboard.press('Escape');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'playing');
});

test('the intro plays from the menu, can be skipped, and ends on its own', async (t) => {
	const { page, errors } = await openGame(t);
	await page.click('#overlay [data-action="intro"]');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'intro');
	await page.clock.runFor(3000); // draws a few frames of the first scenes
	await page.keyboard.press('Space');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'menu');

	await page.click('#overlay [data-action="intro"]');
	await page.click('#board');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'menu', 'clicking the board skips');

	await page.click('#overlay [data-action="intro"]');
	const r = await page.evaluate(() => {
		const G = window.__game, s = G.s(), len = G.introLength();
		for (let t = 0; t < len + 100 && G.s().mode === 'intro'; t += 50) G.update(50);
		return { mode: G.s().mode, len };
	});
	assert.equal(r.mode, 'menu');
	assert.ok(r.len > 30000, 'the intro should run for at least 30 seconds');
	assert.deepEqual(errors, []);
});

test('Play intro always plays STAND PROUD from the top', async (t) => {
	const { page, errors } = await openGame(t, undefined, { fakeSoundCloud: true });
	const STAND_PROUD = '1727508360';
	const player = () => page.evaluate(() => {
		const frame = document.getElementById('music');
		const p = frame && frame.__fake;
		return p ? { src: p.src, calls: p.calls.slice(), count: window.__sc.players.length } : null;
	});
	const ready = () => page.evaluate(() => document.getElementById('music').__fake.ready());

	// Music switched off: Play intro still starts STAND PROUD.
	await page.click('#overlay [data-action="intro"]');
	let p = await player();
	assert.ok(p && p.src.includes(STAND_PROUD), 'loads STAND PROUD');
	await ready();
	assert.deepEqual((await player()).calls, ['play']);
	await page.keyboard.press('Escape');
	assert.equal(await player(), null, 'music off: the player goes when the intro ends');

	// Pressed again while the player is still loading: it still plays once ready.
	await page.click('#overlay [data-action="intro"]');
	await page.keyboard.press('Escape');
	await page.click('#overlay [data-action="intro"]');
	p = await player();
	assert.ok(p.src.includes(STAND_PROUD));
	await ready();
	assert.deepEqual((await player()).calls, ['play']);

	// Music on and another song playing: Play intro switches to STAND PROUD.
	await page.keyboard.press('Escape');
	await page.evaluate(() => {
		const style = document.getElementById('musicStyle');
		style.value = 'Fighting Gold';
		const toggle = document.getElementById('musicToggle');
		toggle.checked = true;
		toggle.dispatchEvent(new Event('change'));
	});
	await ready();
	assert.ok(!(await player()).src.includes(STAND_PROUD));
	await page.click('#overlay [data-action="intro"]');
	p = await player();
	assert.ok(p.src.includes(STAND_PROUD), 'switches to STAND PROUD');
	await ready();

	// Already loaded: a second Play intro rewinds it and plays.
	await page.keyboard.press('Escape');
	await page.click('#overlay [data-action="intro"]');
	p = await player();
	assert.ok(p.src.includes(STAND_PROUD));
	assert.deepEqual(p.calls.slice(-2), ['seekTo:0', 'play']);

	// If the player ignores play(), the game asks again.
	await page.evaluate(() => { document.getElementById('music').__fake.paused = true; });
	const before = (await player()).calls.length;
	await page.clock.runFor(1600);
	assert.ok((await player()).calls.length > before, 'retries play()');
	assert.deepEqual(errors, []);
});

test('Play intro starts the waiting STAND PROUD player during the tap (iPhone)', async (t) => {
	const { page, errors } = await openGame(t, undefined, { fakeSoundCloud: true });
	// A paused STAND PROUD player loads in the background when the page opens.
	const waiting = await page.evaluate(() => {
		const f = document.getElementById('introPreload');
		return f && { src: f.src, calls: f.__fake.calls.slice() };
	});
	assert.ok(waiting && waiting.src.includes('1727508360') && waiting.src.includes('auto_play=false'));
	assert.deepEqual(waiting.calls, [], 'it waits silently');
	await page.evaluate(() => document.getElementById('introPreload').__fake.ready());

	// The tap on Play intro plays it straight away, with no wait for loading.
	await page.click('#overlay [data-action="intro"]');
	const calls = await page.evaluate(() => document.getElementById('music').__fake.calls.slice());
	assert.deepEqual(calls, ['seekTo:0', 'play']);
	assert.equal(await page.locator('#introPreload').count(), 0);

	// Another waiting player is loaded for next time.
	await page.clock.runFor(3100);
	assert.equal(await page.locator('#introPreload').count(), 1);
	assert.deepEqual(errors, []);
});

test('the intro holds on the title card until STAND PROUD has played through once', async (t) => {
	const { page, errors } = await openGame(t, undefined, { fakeSoundCloud: true });
	await page.evaluate(() => document.getElementById('introPreload').__fake.ready());
	await page.click('#overlay [data-action="intro"]');
	const mode = await page.evaluate(() => {
		const G = window.__game, end = G.introLength() + 8000;
		for (let t = 0; t < end; t += 50) G.update(50);
		return G.s().mode;
	});
	assert.equal(mode, 'intro', 'still on the title card while the song plays');
	await page.evaluate(() => document.getElementById('music').__fake.finish());
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'menu', 'the song ending ends the intro');
	assert.equal(await page.locator('#music').count(), 0, 'music off: the player goes with it');
	assert.deepEqual(errors, []);
});

test('the phone d-pad turns the snake and starts the fight', async (t) => {
	const { page } = await openGame(t, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
	assert.ok(await page.isVisible('#dpad'));
	await page.tap('#dpad [data-dir="action"]');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'countdown');
	await page.clock.runFor(2600);
	await page.evaluate(() => { window.__game.s().tickAcc = 0; });
	await page.tap('#dpad [data-dir="up"]');
	const r = await page.evaluate(() => {
		const s = window.__game.s();
		return { mode: s.mode, next: s.queue[0] || s.dir };
	});
	assert.equal(r.mode, 'playing');
	assert.equal(r.next, 'up');
});

test('developer mode previews the ending and defeat gag without playing, and is remembered', async (t) => {
	const { page, errors } = await openGame(t);
	assert.equal(await page.isVisible('#devPanel'), false, 'off by default');
	await page.check('#devToggle');
	assert.ok(await page.isVisible('#devPanel'));

	await page.click('#devPanel [data-dev="ending"][data-diff="hard"]');
	const ending = await page.evaluate(() => ({ mode: window.__game.s().mode, diff: window.__game.s().diff }));
	assert.deepEqual(ending, { mode: 'ending', diff: 'hard' });
	await page.keyboard.press('Space');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'victory');
	assert.match(await page.textContent('#overlay'), /Developer preview/);
	assert.equal(await page.evaluate(() => localStorage.getItem('phansaSnakeHiscores')), null, 'previews never save a hi-score');

	await page.click('#devPanel [data-dev="defeat"]');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'defeatAnim');
	await page.keyboard.press('Space');
	assert.equal(await page.evaluate(() => window.__game.s().mode), 'defeat');

	await page.reload();
	await page.waitForFunction(() => window.__game);
	assert.equal(await page.isChecked('#devToggle'), true, 'remembered after a reload');
	assert.ok(await page.isVisible('#devPanel'));
	await page.uncheck('#devToggle');
	assert.equal(await page.isVisible('#devPanel'), false);
	assert.deepEqual(errors, []);
});
