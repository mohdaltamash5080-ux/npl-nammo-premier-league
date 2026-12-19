# NPL – Nammo Premier League

**NPL (Nammo Premier League)** is an IPL-inspired T20 cricket game for mobile browsers, built with **Three.js (WebGL 2) and Vite**.
It is a night match under floodlights with touch batting, manual bowling, AI fielders and a full two-innings quick match.

> **It runs with zero downloads.** Every model, texture, animation and sound is generated procedurally at start-up.
> The external assets below are optional upgrades. Drop them in and the game picks them up automatically.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173 (also on your LAN – open it on your phone)
npm run build      # production build in /dist (PWA, installable)
npm run preview    # serve /dist
```

Turn your phone to landscape. On Android/Chrome, use **⬇ INSTALL APP** in the menu (or the browser's "Add to Home screen") to install the PWA.

## How to play

| Mode | You | Controls |
|---|---|---|
| **Batting practice** | Bat against an AI bowler (pace, swing, cutters and spin) | **Swipe** the way you want to hit (screen-relative: down = straight drive, left = off side, right = leg side, up = behind square). **Tap** = defend. **LOFT** toggles aerial shots. FRONT/AUTO/BACK sets your footwork. |
| **Bowling practice** | Bowl to an AI batter | Pick a delivery (Pace / Inswing / Outswing / Cutter / Off spin / Leg spin), **drag the marker** on the pitch to set line & length, tap **BOWL**, then tap **STOP** with the needle in the green zone. Accuracy decides pace and how close you land to the marker. OVER/ROUND changes the angle. |
| **Quick match** | 1–5 overs a side. You bat first, then defend the total. | Same controls as above |

**Fours and sixes.** Find the gaps along the ground for **fours**. Turn **LOFT** on and time it well to clear the rope for **sixes**. Lofted shots that are mistimed can be caught in the deep.

Timing is everything. A swipe starts the downswing, and the bat meets the ball about 0.14 s later. Swipe early and the ball goes squarer on the leg side; swipe late and it goes squarer on the off side. Badly mistimed shots give edges and skiers.

### Extras & rules (IPL / T20 playing conditions)

| Call | When | Scoring |
|---|---|---|
| **Wide** | The ball passes the popping crease outside the painted wide line on the off side (0.89 m from middle stump), or behind the batter's legs down the leg side, without touching the bat | +1 run to extras (+ any runs completed). Not a legal ball, so it is re-bowled. Not counted as a ball faced. |
| **No-ball: front foot** | Bowler oversteps the popping crease. When you bowl, this happens if you stop the meter in the dashed **NB** zone at the top. AI bowlers overstep about 3% of the time. | +1 run to extras. Runs off the bat go to the batter. Not a legal ball, and the batter can't be bowled or caught. |
| **No-ball: beamer** | Full toss that reaches the batter above waist height | as above |
| **No-ball: 3rd bouncer** | More than two short balls above shoulder height in one over (IPL allows two) | as above |
| **Free hit** | The next delivery after any no-ball. It carries over if that ball is itself a wide or no-ball. | The batter can't be bowled or caught. The scoreboard shows FREE HIT. |

The umpire signals wides (both arms out), no-balls (one arm out), fours, sixes and outs. The over tracker shows `wd`/`nb` in orange, and the scoreboard shows the extras total. Byes, leg-byes and LBW are not modelled yet.

### Running between the wickets

After you hit the ball, a green **RUN** button appears. Tap it to set off; tap again mid-run to call for the next one (it turns gold, e.g. **2 ✓**). Choose the style in **Settings → Running**:

- **Auto + Run button** (default): the batters take the safe runs themselves, and you can push for extra ones.
- **Manual**: the batters only run when you tap RUN.

**Run-outs.** If a fielder's throw reaches the stumps before a batter has made their ground at that end, that batter is run out. It can be either the striker or the non-striker. Runs already completed still count, and run-outs can happen on no-balls and free hits. The keeper and bowler move to the stumps to take the return, and fielders throw to the end where the batter has further to go.

Desktop keys for testing: arrow keys / Q E Z C to hit, Space to defend, R to run, B to bowl.

## Features

- **Stadium**: mown-stripe outfield (macro texture plus a shader-blended grass detail texture), painted pitch with creases, cracks and footmarks, LED stumps with flashing zing bails, a scrolling LED advertising ring, a two-tier bowl with up to 20k instanced animated spectators who jump on boundaries, 8 floodlight towers with lens flares, sightscreens, a roof and a giant screen showing SIX / FOUR / WICKET.
- **Lighting**: ACES tone mapping, PBR (MeshStandard and Physical) materials, an IBL environment, PCF soft shadows tightly fitted around the square, and bloom on High/Ultra.
- **Players**: 14 fully 3D athletes built from sculpted lathe profiles (tapered, muscled limbs and a V-taper torso). They wear team kits with names and numbers on the back. Batters have helmets with grilles, pads, gloves and a stickered bat; there is a keeper, and an umpire in hat and coat.
- **Animation**: keyframe clips with Catmull-Rom splines and crossfades. The bat is driven by a parametric swing plane, and analytic two-bone IK keeps both gloves on the handle. Keeper and fielder hands also use IK to meet the ball.
- **Physics**: quadratic drag, late swing, seam movement, spin turn and grip on the bounce, surface-dependent restitution and friction, and rolling resistance. A shooting solver lands each delivery on the chosen spot.
- **AI**: the bowler picks varied lines, lengths and types. The batter reads line and length, leaves wide balls, aims for gaps, and its timing error grows with delivery quality. Fielders intercept along the predicted ball path, take or drop catches, pick up and throw to the right end. The batters judge their own runs.
- **Presentation**: long-lens broadcast camera (or a behind-the-batter view via 🎥), a shot-following camera, a boundary/wicket orbit, slow-motion highlight replays (full scene recorded every frame), a speed gun, a broadcast-style scoreboard, fireworks, and synthesised crowd, bat and stump audio.
- **Mobile**: landscape lock, Low/Medium/High/Ultra/Auto presets, a 30/60 FPS cap, adaptive render resolution, and an offline PWA.

## Project structure

```
src/
  main.js                 boot, UI wiring, game loop, PWA registration
  Game.js                 match flow / state machine (prep → run-up → delivery → flight → live → dead → replay)
  core/
    Engine.js             WebGL2 renderer, post-processing, adaptive resolution
    Quality.js            graphics presets + device auto-detection
    AssetManager.js       GLTF + Draco + KTX2 + Meshopt loading of optional assets
    Settings.js           persisted settings
  world/
    Stadium.js            field, pitch, stands, crowd, lights, boards, big screen
    Wickets.js            LED stumps & bails
    Textures.js           procedural canvas textures (grass, pitch, ads, kits, ball)
  characters/
    Humanoid.js           skeleton, sculpted body, kit, equipment, IK, replay serialisation
    Body.js               body-part geometry builders, bat, ball
    Animator.js           keyframe sampler + crossfades
    Clips.js              animation library (run, bowl, bat strokes, keeper, umpire signals…)
    Actor.js              locomotion / steering on top of Humanoid + Animator
    GLBFollower.js        drives a rigged GLB character from the procedural rig
  gameplay/
    BallPhysics.js        flight model + delivery solver
    BatSwing.js           parametric bat swing + two-handed IK
    Fielding.js           fielding AI, catches, throws
    Running.js            running between the wickets
    MatchState.js         scoring, innings, result
  camera/CameraDirector.js  broadcast camera rigs
  replay/Replay.js        record / slow-motion playback
  fx/Effects.js           ball trail, fireworks, pitch markers
  audio/AudioManager.js   Web Audio synthesis
  ui/                     HUD, input (touch/mouse/keys), CSS
public/                   manifest, service worker, icons, assets/
scripts/optimize-assets.mjs  glTF-Transform compression pipeline
```

## External assets (optional upgrades)

The game looks for these files at start-up. Each one replaces its procedural fallback when present. Put source files in `/assets-src`, then run `npm run optimize-assets`. That compresses them with Meshopt and WebP textures (max 1024 px) into `public/assets/models/`.

| File (in `public/assets/models/`) | What it is | Where to get it | Notes |
|---|---|---|---|
| `batter.glb` | Rigged humanoid in cricket whites/coloured kit with helmet and pads | **Mixamo** (free with an Adobe account) for the rig: upload a cricket-kit model or pick a Mixamo character, download *FBX, T-pose, with skin*, then export GLB from Blender. Cricket-kit models can be found on Sketchfab/CGTrader (check the licence). | Must use standard humanoid bone names (Mixamo `mixamorig:Hips`, `LeftArm`, `LeftForeArm`, `LeftUpLeg`…). Keep it under 15k triangles for mobile. |
| `bowler.glb` | Rigged humanoid in playing kit | Same as above | |
| `fielder.glb` | Rigged humanoid in playing kit + cap | Same as above | Used for all 9 fielders and the keeper. |
| `animations.glb` *(optional)* | Baked clips named `Idle`, `Run`, `Celebrate`, `Catch`, `Throw` | **Mixamo** animations (Idle, Running, Victory/Cheering, Catching, Throwing), applied to the same skeleton and merged in Blender | Mixamo has **no cricket batting or bowling clips**. Batting and bowling stay procedural (they are tied to physics timing). For mocap-quality strokes you need a cricket mocap pack or your own capture. |
| `bat.glb` *(optional)* | Cricket bat | Any CC0/CC-BY model, or model it in Blender (≈ 0.86 m long, handle at the origin, blade along −Y, face along +Z) | |
| `stadium.glb` *(optional)* | Replaces the procedural stands/roof | Sketchfab "cricket stadium" models (check licence), or your own | Keep the pitch centred at the origin with the pitch along Z; the field, pitch and wickets stay procedural. |

**How the GLB characters work:** `GLBFollower` retargets every frame by pointing each GLB bone the same way as the matching procedural bone. Batting, bowling, IK and contact timing keep working with any standard humanoid rig. Baked clips from the file (e.g. `Celebrate`) can be played with `follower.playOverride('celebrate')`.

**Textures (optional).** The procedural grass, pitch and kit textures already look good at broadcast distance. For close-up realism, CC0 PBR sets from **Poly Haven** or **ambientCG** (e.g. a grass set and a dry soil set for the pitch) can be loaded in place of `grassDetailTexture()` / `pitchTexture()` in `src/world/Textures.js`. Use 1–2K, KTX2 or WebP.

**Audio (optional).** All sounds are synthesised. Recorded crowd ambience, bat-on-ball and stump hits can come from Freesound (check each clip's licence) and be played through `AudioManager`.

> Not tested here: the GLB path is implemented, but it was not exercised with real Mixamo files in this build. Expect to adjust scale or rest pose for your particular model.

## Performance notes

- **AUTO** quality maps the GPU/memory to a preset. Adaptive resolution then scales the render between the preset's minimum (55–75 %) and 100 % to hold the 30/60 FPS target.
- Low: no shadows, 1.8k spectators, 1K field texture, no MSAA. Medium: 1K shadows, 5k spectators. High: soft 2K shadows, bloom, 11k spectators. Ultra: 4K shadows, 20k spectators, 4K field.
- Spectators are a single `InstancedMesh` animated in the vertex shader. Only one light casts shadows, and its frustum is fitted to the square. Distant players get blob shadows.

## Expanding

- New delivery types go in `DELIVERIES` in `Game.js`; new shots go in `PATHS` in `BatSwing.js` plus a body clip in `Clips.js`.
- `MatchState` already tracks batters, bowlers and overs, so a full T20 is mostly a matter of raising the overs and adding a bowler rotation UI.
- Team names, players and kits are in `TEAMS` (`MatchState.js`). All of them are fictional.
