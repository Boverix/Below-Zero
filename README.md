# LAST LIGHT: BELOW ZERO

A complete, playable, post-apocalyptic first-person shooter that runs entirely in the browser.
Five campaign levels, five weapons, three enemy classes plus two boss fights, a procedurally
synthesised soundtrack, full menus, settings, key rebinding, and save/load. No backend, no build
step, no external services: just static files.

> *2047. The surface sits at forty below. A signal repeats on a dead Directorate frequency. Someone has to go and see what is calling.*

## Quick start

You need any static web server (ES modules and import maps do not work from `file://`).

```bash
# option 1: Python (preinstalled on most systems)
python3 -m http.server 8080

# option 2: Node (no dependencies, bundled)
node server.mjs 8080

# option 3: any other static server
npx serve .
```

Open **http://localhost:8080/** in a current Chrome, Edge, Firefox or Safari (WebGL2 recommended,
WebGL1 fallback is provided by three.js). Click **New Game**. Headphones recommended.

## Controls (all rebindable under *Settings → Key Bindings*)

| Action | Default | | Action | Default |
|---|---|---|---|---|
| Move | `W A S D` | | Reload | `R` |
| Look | Mouse | | Use / interact | `E` |
| Sprint | `Shift` | | Flashlight | `F` |
| Crouch | `C` | | Gas mask | `G` |
| Jump | `Space` | | Medkit | `H` |
| Fire | Left mouse | | Weapons | `1`-`5`, wheel, `Z` / `X` |
| Aim down sights | Right mouse | | Journal / objectives | `Tab` |
| Pause | `Esc` or `P` | | Fullscreen | Settings menu |

Gamepad: left stick move, right stick look, RT fire, LT aim (auto-detected).

**Touch (phones / tablets):** controls appear automatically on touch devices. Play in landscape. Drag on the left side to move (push the stick fully forward to sprint), drag on the right side to look, and use the on-screen buttons: FIRE, AIM (hold), JUMP, CROUCH (toggle), RELOAD, USE, SWAP weapon, LIGHT, MASK, MED, LOG (journal) and II (pause). First launch on a touch device defaults to Low quality at 75% resolution; change it under Settings. Serve the folder over your local network (`python3 -m http.server 8080`, then open `http://<computer-ip>:8080/` on the phone) or host it online (see below). Opening `index.html` directly from the phone's file manager does not work, because browsers block ES modules on `file://`.

## Gameplay notes

* **Light is life.** The flashlight drains a battery (swap in spares automatically). Dark rooms hide you from enemies, lit ones do not.
* **Radiation** (green pools, `~`): wear the gas mask (`G`). Filters drain only while you are in contaminated air; spares are swapped in automatically. Sludge (`%`) poisons and slows you.
* **Ammo is scarce.** Soldiers drop ammunition sometimes. Barrels explode and chain-react; use them.
* **Enemies hear.** Gunfire, sprinting and landing make noise that draws patrols; crouching and darkness make you harder to see.
* **Checkpoints** (blue beacons) autosave. Death restores the last checkpoint. Manual saves: *Pause → Save Game*.
* Documents you find are kept in the journal (`Tab`) and tell the story of the Cascade.

## The campaign

1. **Ember Station** — a dead metro platform, a missing fuse and a pack of nest-dwellers.
2. **The Veins** — flooded maintenance sewers, radiation, a guarded boiler house.
3. **Bunker Echo** — a Directorate shelter whose garrison never left; the Warden waits in the generator hall.
4. **Halden Deep** — Facility Nine's laboratories; data core, quarantine lock, a hidden heavy weapon.
5. **Lazarus** — the reactor, Subject Zero, and a purge timer.

Difficulty (Scout / Veteran / Survivor) scales enemy health, damage and accuracy.

## Project structure

```
index.html            page shell (canvas, HUD mount, import map for three.js)
server.mjs            optional zero-dependency static server
css/                  style.css (base) · hud.css · menus.css
js/
  main.js             boot, WebGL check, error overlay, first-gesture audio unlock
  game.js             Game class: renderer, composer/bloom, loop, state machine, level flow, saves
  gameplay.js         per-frame gameplay: interaction, pickups, triggers, hazards, action DSL, radio, barrels
  levels.js           ASCII map → merged, baked-light geometry, props, doors, pickups, nav
  levelData.js        the five levels: zones, legends, objectives, triggers, decor
  levelMaps.js        generated ASCII maps (tools/mapgen.py)
  physics.js          grid + AABB world, player body, circle movement, DDA raycasts, doors
  nav.js              A* navigation grid
  player.js           first-person controller (crouch, sprint, jump, fall damage, bob)
  weapons.js          weapon definitions, viewmodel rig, recoil, reload, firing
  weaponModels.js     procedural weapon meshes
  enemies.js          enemy definitions, procedural rigs, pooling, damage, projectiles
  enemyAI.js          melee / ranged / boss state machines, cover, senses, squad alerts
  effects.js          pooled particles, decals, tracers, casings, muzzle lights, atmosphere
  lighting.js         dynamic light pool + flashlight
  audio.js            procedural Web Audio engine (SFX, ambience, adaptive music, radio)
  textures.js         procedural PBR-ish textures and materials (no image assets)
  ui.js               HUD, menus, settings, journal
  display.js          stage sizing, aspect letterbox, UI scale, fullscreen helpers
  input.js            keyboard, mouse, pointer lock, gamepad, touch, rebinding
  touch.js            on-screen touch controls (stick, look zone, buttons)
  settings.js         validated, persisted settings and quality presets
  saveSystem.js       LocalStorage saves with checksum, validation and backup recovery
  inventory.js · story.js · utils.js
  vendor/             three.js r170 + postprocessing (MIT, local copy)
tools/                mapgen.py (level generator + connectivity verifier), check.sh (syntax check)
tests/                Playwright smoke / flow / AI / UI tests (see below)
```

Everything is procedural: textures are painted on canvas at load time and every sound is
synthesised with the Web Audio API, so there are no binary assets to download.

## Graphics, performance & quality

*Settings → Graphics*: quality (Low / Medium / High), resolution scale, FOV, adaptive resolution, FPS counter, **screen shape** (fill the window edge to edge, or a 16:9 / 16:10 / 21:9 / 4:3 letterbox centred in the window), **interface scale**, and **fullscreen** (button in Settings, the Pause menu and a corner button in menus; optional auto-fullscreen when a mission starts; locks landscape on phones where the browser allows it). Layout follows the browser size live (window resize, rotation, mobile address-bar changes), and render resolution is capped by a pixel budget so 4K and high-DPI screens stay smooth.

| | Low | Medium | High |
|---|---|---|---|
| Flashlight shadows | – | ✔ | ✔ (higher res) |
| Bloom | – | – | ✔ |
| Dynamic lights | 3 | 4 | 6 |
| Particles / decals | 500 / 24 | 900 / 48 | 1600 / 96 |
| Texture size | 256 | 512 | 512 + normal maps |
| View distance | 38 m | 52 m | 70 m |

Techniques: baked per-vertex lighting and ambient occlusion, geometry merged per material per 6×6-cell
chunk with distance culling, instancing for repeated props, pooled enemies / particles / decals /
casings, budgeted A* and cover searches, update-rate LOD for distant AI, and an adaptive resolution
governor that lowers render scale (then quality) if the frame rate stays below ~35 FPS and raises it again when there is headroom.
Texture size changes apply from the next level load.

## Saves & settings

Stored in `localStorage` (`lastlight.save.v1.*`, `lastlight.settings.v1`). Saves carry a checksum and a
rolling backup; corrupted data is detected, recovered from backup if possible, otherwise discarded
without crashing. Slots: autosave + 3 manual slots.

## Hosting online

The game is a static site; upload the project folder as-is (everything except `tests/` and `tools/` is needed).

* **GitHub Pages** — push to a repository, *Settings → Pages → Deploy from branch*, choose the root. Works at `https://<user>.github.io/<repo>/` because all paths are relative.
* **Netlify / Cloudflare Pages / Vercel** — drag the folder into the dashboard (no build command, publish directory `.`).
* **Any web server** — nginx/Apache/S3+CDN. Make sure `.js` is served as `text/javascript`. HTTPS is recommended: pointer lock and fullscreen work everywhere, and some browsers restrict audio on insecure origins other than `localhost`.

No cookies, no analytics, no network requests after the page loads.

## Testing

```bash
python3 -m http.server 8123 &              # serve the game
tools/check.sh                              # syntax-check every module
cd tests && NODE_PATH=$(npm root -g) OUT=/tmp/shots node smoke.cjs   # needs: npm i -g playwright
```

`tests/*.cjs` drive headless Chromium through the real game: boot and level load (`smoke`, `levels`),
combat / respawn / memory (`play`), objective flow, doors, keys, save & load (`flow`), every menu and real
keyboard input (`ui`), enemy AI, boss fights and the purge timer (`ai`). A debug handle `window.__LL`
(`game`, `ui`, `audio`, `settings`, `input`) is exposed for tests and tinkering, e.g. `__LL.game.player.god = true`.

## Browser notes

* Chrome / Edge: best performance. Firefox: fully supported. Safari 16.4+: supported (import maps required).
* Audio starts on your first click or key press (browser autoplay rules).
* If pointer lock is refused (some embedded frames), the game falls back to unlocked mouse look; click the game to retry.
* Integrated GPUs: use *Low* quality or lower the resolution scale; the adaptive governor will also do this for you.

## Credits & licence

Game code, design, writing, procedural art and audio: this project. three.js r170 (MIT) is bundled in `js/vendor/`.
The story and all characters are original fiction.
