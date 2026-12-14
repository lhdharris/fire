# Fire

Real fireplace footage (a genuine camera recording), enhanced, that plays along with whatever music the laptop is playing.

## Run

`./run.sh` (the tuning version; **fire** in the app grid is the installed desktop app). It starts the audio server on port 8766 if needed and
opens Firefox. Move the window to any screen (Super+Shift+←/→), then press **F** for full screen.

## The desktop app (what people get)

There is no web version: people install **fire**, a desktop app for Windows, Mac and Linux, which
hears everything the computer plays (never the microphone). It's `public/` in release form
(`RELEASE = true` in `app.js`): just the fire, with **christmas** (on at the start of every launch),
**dull colors** and **sleep**; the chosen tuning built in (`TUNE_BASE`); no tune panel, compare views,
sensitivity, spark, spark-motion or clip settings; the 60 fps clip only. It opens full screen (Esc
leaves it, **F** toggles it); hold anywhere for the menu (**full screen**, **dull colors**…).

- `desktop/`: the Electron app. `main.js` runs the app's own copy of `server.js` on a free local port
  and shows the page in a black window with no menu bar.
- How it hears the computer: on **Linux** that server captures the default output with `parec`, as
  `run.sh` does (needs PulseAudio or PipeWire). On **Windows** and **Mac** (macOS 14.2+) the page asks
  for a screen capture with system audio and the app grants it at once with no picker; only the sound
  is used. A Mac asks the first time ("fire would like to record system audio").
- `./run-app.sh`: run the app from this folder (no packaging), for testing.
- `./make-app.sh linux|win|mac`: build installers into `desktop/dist/` (Linux: AppImage; Windows:
  setup .exe; Mac: .dmg and .zip for Apple silicon and Intel). `./make-app.sh stage` only assembles
  `desktop/stage/`, the app's files.
- **Releases** are built on GitHub (`.github/workflows/release.yml`), each platform on its own machine,
  the Mac app signed with the Developer ID certificate and notarized with the App Store Connect API key
  (the same as innernet's, from `~/.config/innernet/apple`): push a tag
  (`git tag v1.0.1 && git push origin v1.0.1`) and the release appears with all the files. The
  workflow lists the repository secrets it needs; without them the Mac build stops rather than
  release an unsigned app.
- For testing, `FIRE_SHOT=/path/shot.png` makes the app save a picture of its window after 8 s and quit.

## Controls

- Move the mouse: **christmas**, **dull colors** and **sleep** appear top-right.
  - christmas (key **C**): every spark becomes a glowing, twinkling red, green or
    white sparkle, layered into the fire: most drift behind the flames (hidden where the flames are
    bright), a few in front; they drain to grey and fade with the sleep wind-down.
    Every 30–90 s (counted from the end of the last one), ~290 extra sparks rise out of the fire
    already in the picture's red, green and white, but linger, whirling above the fire for about 5 s. Then over ~3 s
    they spiral together, turning into christmas sparkles, into a picture (about half the screen
    height, a random place and size on the left or right of the fireplace, never the same picture
    twice running): a snowman, christmas tree or reindeer (drawings from ../music-visualizer), or a present
    (`public/xmas-shapes.js`). The sparkles are scattered evenly through the drawing (fresh
    each time, no grid) with a little depth, at a random upright angle, slowly turning, in perspective;
    it twinkles for a moment, then floats up off the screen.
  - dull colors (key **D**): colours a fifth less saturated and a touch dimmer, calmer for kids.
  - sleep (key **S**): tap to step 5m → 15m → 30m → 60m → 90m → off (it counts down). Over the last
    5 minutes the colour drains steadily out, the flames dull and the footage slows, sparks and
    music effects stop, and it fades to black exactly when the time is up; then drawing stops. Tap **wake** to bring it back.
- **t** (or "tune" in the menu): the tune panel down the right, the fire stepping aside for it. A
  slider for every amount at play, each a multiplier on the built-in amount; every visitor starts on the
  chosen tuning (`TUNE_BASE`, settled 2026-12-13), and "reset" / double-click return to it. Grouped
  picture (overall strength; for each zone, base with the bass, body with the mids, tips with the
  treble, its darkest (how far it dips when that sound is quiet) and its lightest (how bright it rises
  when loud); zone response speed; footage speed, which changes only the fire: while comparing, the
  original plays from its own copy of the video at the clip's own speed, on the same moment while
  footage speed is 1, running apart otherwise), sparks (amount, bursts on beats, more with treble, snare sprays, hi-hat flicks,
  treble turns them, lifetime, brightness, size) and motion (spark speed, swirl of the air, music
  stirs the air, swirls on beats, updraft, crackle flicks). Remembered per browser. `TUNE_DEF` in `public/app.js`.
- **r** (or "regions" in the menu or tune panel): the region editor (dev version only). Drag on the
  picture to draw a shape around part of the fire; it lights with the sound you pick for it: **kick**,
  **bass**, **snare**, **hi-hats**, **vocals** (~250 Hz–3 kHz), **treble** (above ~3 kHz) or **volume**.
  Each shape has: **lights above** (how loud that sound must get first; the bar under the slider is the
  sound right now, and its white part beyond the dot is what lights the shape), **darkest** and
  **lightest** (the shape's light runs from darkest, while music plays but its sound is below "lights
  above", to lightest, at the sound's loudest; each from −90% darker to +250% brighter, 0 unchanged;
  with no music at all the shape is the footage; while you drag either, or soft edge, the shape is
  held at it on the picture), **fades over** (how long it lingers),
  **soft edge**, and whether it lights the **flames only** (the default: the bricks keep their look)
  or **everything** inside it. Drag a shape or its points to move them; double-click its edge to add
  a point, a point to remove it; delete / ctrl+z undo; Esc lets go, then closes. Up to 8 shapes. They
  are saved as you go into `public/regions.json` (through the dev server's `PUT /regions`, which only
  this machine's page can use), and the app ships that file, so what is drawn is what everyone gets.
  `?regions` opens the editor at once. Code: `public/regions.js`.
- **b** (or "compare" in the menu or panel) cycles off → side by side → overlap, with titles
  "original" (the footage exactly as filmed) and "with music" (the fire as shown), same moment, sparks
  only on the "with music" side. Side by side: each the whole picture. Overlap: one picture, original
  left of a divider you drag, with music right of it (remembered). `?compare=side|overlap&split=0.5`,
  `?tune`; `?t_<key>=value` sets one tuning value for a visit (e.g. `?t_baseLight=2`).
- Hold anywhere (or right-click) for the menu: full screen, music from (web version), sensitivity, sparks, spark motion.
  - spark motion: **swirling** (experimental, the default) carries the sparks on rising, churning air
    with little vortices rolling off the flames; each beat rolls up a fresh pair and louder music stirs
    it harder. **calm** is the original gentle drift.
- While full screen the computer is kept awake (screen wake lock), until the sleep timer has finished.
- "Waiting for music." shows from 16 s to 41 s of silence.

## How the music moves it

The sound is split into the parts of a song, and each has its own clear job:

| part of the song | heard in | what the fire does |
|---|---|---|
| kick drum (hits) | lows | the whole fire thumps brighter; flames flare at a spot, with a spark burst |
| bass line (held) | lows | lights the **base** of the fire, and the back wall and bricks with it |
| vocals, melody, chords (held) | mids | a slow, gentle swell in the **body** of the flames |
| snare, claps (hits) | ~300 Hz–5 kHz, with body | a fast spray of sparks from one spot, which flares |
| hi-hats, cymbals (hits) | ~6–14 kHz | sparks change direction; a flick of sparks off the tips |
| brightness, air (held) | highs | a slow, gentle swell at the flame **tips** |

So frequency maps to height, like a spectrum display in the flames. Soft parts barely show, loud
parts show strongly.

**Test only, don't publish:** `media/long.webm` ("long (test)" in the menu, `?video=long`) is a 1-hour 720p
fireplace video downloaded from YouTube (CINEMATICJ, "1 hour Fireplace burning Logs relaxing with
sound"). It isn't licensed for reuse and is 506 MB; delete it from `public/media/` before putting the site
online. It plays straight through with no music layers, and the picture is drawn at 720 rows to match.

Two clips: **roaring** (`media/fire-loop.webm`, 29.5 s, Pexels; made from `media/fire.webm`, see below) and **low and subtle** (`media/subtle.webm`, 10 s,
a quiet log fire; 24 fps, keyframe every 2 s). Switch with the menu's "fire" item (remembered) or
`?video=subtle`. On the subtle clip the music reactions use strength 0.9 (roaring: 0.85),
70% of the sparks), and since it's a dark clip its flames are judged brighter (`see: 2.2`) so the effects
still find them and music layers are shorter passes. Each clip's settings are in `VIDEOS` in `public/app.js`.

**Roaring plays at 60 fps**: `fire-loop60.webm` (76 MB, 2286 frames, 38.1 s) is the seamless loop
with AI in-between frames (RIFE v4.6, rife-ncnn-vulkan, on the laptop's GPU; the wrap was
interpolated too, so the loop stays seamless), already at the speed it's shown, so it plays at its
own rate and every screen refresh gets a new frame of fire. VP9 1080p60, 16 Mb/s two-pass, `-g 240`.
The 30 fps loop stays as "roaring (30 fps)" in the menu (`?video=fire30`). `?fps` shows "fire N fps":
the new frames of fire actually shown each second.

**Roaring is pure** (`pure: true` in `VIDEOS`): the footage exactly as filmed (`fire-loop.webm` has the
same pixels as `fire.webm`), and the music lights zones of the fire: the base with the bass, the
body with the mids, the tips with the treble. While music plays each zone runs from ~20% darker than
the footage (its part of the sound quiet) up to its peak (loud), so the range of the sound shows
without anything getting over-bright; with no music it is the footage. Colours never shift and nothing
is pushed past full, so no flame turns white (strength `PUNCH`). Sparks at half the usual number
(`sparks: 0.5`), still more with the treble; the christmas pictures keep their full 290. No glow, flares, thump, contrast, dip,
shimmer or quiet dimming.
Everything below describes the other clips.

Colour: the footage's own colours are kept; with no music the picture is the footage
25% darker (`QUIET_DIM`, eased in over ~4 s of quiet, straight back when music starts; no grade,
tint or vignette). Music brightness effects are at half strength (`LIGHT` 0.5, on top of `PUNCH`;
sparks use `PUNCH` alone); the music only brightens or darkens each pixel (and only what it pushes
past the footage's own brightness is eased back). The video plays at
91% speed, nudged ±10% by the music.

Overall strength: `PUNCH` in `public/app.js` scales every music reaction (light, dark, spark
quantities, spark turns, swirl) together; it's 0.85 on the roaring clip, kept low so every reaction stays subtle. The quiet, no-music fire doesn't depend on it.

- Beats and treble throw sparks; the firelight glow swells with the overall level.
- Bass deepens the contrast: dark areas darker and bright flames brighter, with a wide dynamic range:
  light bass barely moves it, strong bass ~8%, the heaviest hits ~10%. It snaps in on each hit and
  eases off a little slower.
- Between the beats, while music plays, the whole fire dips darker as the bass falls away (darks up to
  12%, flames 7%), and each hit lifts it straight back, so it breathes dark–bright with the rhythm.
  With no music there is no dip.
- Treble changes steer the sparks: each sudden jump in the treble turns every spark by a random angle
  (bigger jumps, bigger turns, up to about ±60°) and shifts the swirling air, so busy, changeable treble
  keeps them darting about.
- Heat shimmers gently above the flames.
- The music nudges the footage's speed between ×0.9 and ×1.1: half on the tempo (~80 bpm or slower
  toward 0.9, ~160 or faster toward 1.1), half on how loud and busy it is; ×1 with no music. Eased
  over a few seconds, in steps of 0.01. "music changes speed" in the tune panel sets how far it goes
  within that range. The compare original keeps the clip's own speed. The sleep wind-down slows it.
- With no music it's a calmer fire: over ~4 s of quiet the firelight on the
  bricks softens, the shimmer lightens and only a few sparks drift up. Music wakes it within about a second.

The clip is played at about 0.43× real speed (half-speed encode of real 60 fps footage, 30 s at 30 fps
with a keyframe every 128 frames ≈ 4.27 s, then 0.85× playback). Slower versions (a further 2× with
interpolated frames) were tried and set aside in `unused-slow-video/`.

**roaring loops seamlessly, with only one copy of the fire ever on screen** (no crossfade, no music
layers). `fire-loop.webm` is frames 20–901 of `fire.webm`, the most alike end/start pair in the clip,
plus two in-between frames made by AI frame interpolation (RIFE v4.6, rife-ncnn-vulkan, runs on the
laptop's AMD graphics) that carry the last frame back into the first. Across the join the picture
changes no more than between any two ordinary frames. The app holds a second copy paused on frame 0 and
cuts to it the moment the first ends. Re-encoded VP9 1080p30, `-g 128`, 11 Mb/s two-pass.
`seamless: true` in `VIDEOS` selects this; the subtle clip still uses the scheme below.

Otherwise (the subtle clip), with no music it's just the fire: one copy plays the whole clip and loops, joined by a 3 s crossfade
into a second copy starting from the top. Music brings in one more copy at another moment of the clip
(fading in over ~3 s, out over ~8 s after the music stops, then it stops decoding). That layer fades in
and out over each pass (sin², 14–22 s of footage, up to 50% of the picture) and restarts at a random
keyframe only while invisible, so no join shows. `?three` brings back the older scheme of two music
layers, half a pass apart.
Flames are combined "lighter wins", so overlaps don't look see-through. (A longer real recording would
still be better, but Pexels blocks scripted downloads: download one in the browser and encode it the
same way, VP9 1080p30 with `-g 128`.)

## Footage credit

"Burning Logs in a Fireplace" by Volodymyr Kostiev on Pexels
(https://www.pexels.com/video/burning-logs-in-a-fireplace-13270910/), a real recording, used under
the Pexels licence (free to use; credit appreciated, not required). Changes: slowed to half speed, scaled to 1080p30,
audio removed, lightly graded, looped, and effects added on top.

## Saved for later

`later-fluid-sim/` holds the GPU fluid-simulation version of the fire (see its README).

## Safety

At most 60 frames a second and 1080 rows. To keep frames smooth: video frames are copied into the
GPU in place, unflipped; only the main track builds blurred levels; copies mixed out are never read
by the shader; the videos sit (invisibly) in the page so Firefox keeps decoding them at full rate; and
playback speed changes are rare. If frames still run slow (under ~45 fps for 2 s) the resolution drops automatically, and if the graphics chip resets, the page reloads.

## Debug

`?fps` (frame rate, dropped frames, render rows and videos mixed, in the hint line), `?demo` (synthetic 120 BPM track), `?warm=S&at=T` (simulate S seconds of music on video frame T and snapshot),
`?dull`, `?xmas`, `?pic=tree` (a christmas picture 2 s in; with `?xmas&warm=10` it is caught mid-hold), `?sleepat=S` (the sleep timer ends S seconds from now).
Headless screenshots on this laptop must use software rendering:
`LIBGL_ALWAYS_SOFTWARE=1 GALLIUM_DRIVER=llvmpipe MOZ_WEBRENDER_SOFTWARE=1`.
