# Snake's Bizarre Adventure

A snake fight against DIO. Website can be found at https://phansa.github.io/Snake/

## How to play

- Pick **Easy**, **Medium** or **Hard**, then press Space (or tap Start).
- The game opens on a title screen: press **START** (or Space) to pick a mode. **Play intro** on the title screen or menu shows a rough stick-figure opening set to one full play of STAND PROUD (click, tap, Space or Esc skips it).
- Steer with the arrow keys or W A S D. On phones, swipe the board or use the on-screen pad.
- Ram DIO (the blue square) to damage him. Every hit grows your tail, and a longer tail hits harder.
- Hit DIO again within 3 seconds to build a combo: each chained hit does +1 extra damage (up to +2). Getting hit, cut or crashing breaks the combo.
- Don't hit the walls or your own tail: every crash costs time.
- Red lanes warn that DIO is throwing knives. A knife to the head costs time; one to the body cuts your tail off.
- When DIO shouts "ZA WARUDO!" he stops time: you freeze while he repositions and surrounds you with knives.
- Grab the gold clock to stop time yourself. DIO, his knives and the clock freeze, your hits deal +1 damage, and you can smash knives.
- When DIO stops time, about 1 in 5 times Jotaro has a book under his coat (as in the show): a glowing book appears and the knives stick in it instead of you.
- Grab the yellow star power-up: it hits DIO, adds 1 second, and makes you invincible for 2 seconds.
- Three times every fight, at random moments, DIO drops a Road Roller: most of the board turns red for 3 seconds and only a two-column green lane is safe. If your head is caught you lose time (20s Easy, 30s Medium, 40s Hard) and half your snake; if only your tail is caught it's cut off with no time lost; dodge one in the last minute to gain 20 seconds; your time stop or star invincibility makes you immune to it.
- Drain DIO's health before the 3-minute clock runs out. He gets faster and more aggressive every minute, or sooner once he drops to two-thirds and then one-third of his health.
- Beat DIO to watch the ending play out on the board (click, tap, Space or Esc skips it; **Watch ending** on the victory card replays it). Lose, and you stay a snake.
- P or Esc pauses. Hi-scores are saved per difficulty in your browser.

No build step: open `index.html` in a browser, or serve the folder with any static server.

## Tests

Integration tests load the real page in headless Chromium and WebKit (Safari's engine) with Playwright and check the game rules: combos, crashes, Road Rollers, the star power-up, phases, knife scaling, win and lose screens, pause, the intro and the phone d-pad. GitHub Actions runs them in both browsers on every push and pull request.

```bash
npm install
npx playwright install chromium
npm test
```

To run them in WebKit instead:

```bash
npx playwright install webkit
BROWSER=webkit npm test
```

## Credits

Dio Source - https://www.dreamwidth.org/userpic/7730464/2240087

Favicon - Jotaro anime art, from an image thumbnail (cropped to the face)

Genji Sounds Source - https://overwatch.gamepedia.com/Category:Genji_sound_files
