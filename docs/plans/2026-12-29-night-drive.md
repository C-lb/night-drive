# Night Drive: design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A car that drives itself through a neon city at night, or along an open road, while your Spotify plays.

**Architecture:** Driving logic (roads, car, self-driving, traffic) is plain JavaScript with no Three.js, so it runs in unit tests. Both scenes describe their roads as the same kind of lane graph, so one self-driving planner, one traffic system and one car work in both. A small local helper inside the Vite server controls the Mac's Spotify app.

**Tech stack:** JavaScript ES modules, Three.js 0.188.0 (`three/webgpu`, `three/tsl`), Vite, Vitest. Rendering code starts as a copy from `~/snow-rally` (branch `build-game`).

**Spec:** Part 1 of this file.

---

# Part 1: Design

## Intent

The owner wants something to put on and watch: a night drive with their music playing. It has to look good with nobody touching it, and be pleasant to take over.

**Decided by the owner:** city at night with neon signs; after a good stretch the car signals and turns; an FSD mode; music through Spotify; a second, roadtrip version; view from behind the car first, then from inside.

**Added by the owner on 29 Dec, after work began:** the feel of a real, vibrant city seen in something like Google Earth, but with the streets empty: a Chinese city, Hong Kong, Japan, San Francisco or New York. It applies to the roadtrip as well.

**Added by the owner on 30 Dec:** the drives go at 80km/h or more, with no stopping at all. This wins over any lower speed, red light or hairpin below.

- **Roadtrip:** with FSD on, never under 80 once up to speed. Straights 100 to 110, winding parts 85 to 95, no bend under about 200m radius, and junctions are forks and wide slip roads instead of right-angled turns. The pass climbs in long sweeps, without hairpins.
- **City:** 80 on streets and 90 on avenues. Every light is green for the car, and nothing makes it stop. A right-angled corner can't be taken at 80, so it rolls through those as fast as is comfortable, and turns come less often (builder's call). Sideways force may reach 3 m/s² there, instead of the 2.5 below (builder's call).
- **Light traffic** keeps up or keeps out of the way. Driving by hand, the person can still brake and stop.

**Told to the owner, not objected to:** one new app separate from Snow Rally, reusing its car and rendering; a local helper controls the Spotify desktop app instead of Spotify's web API; it works on their Mac only; the inside view has a dashboard, a wheel that turns by itself, and a centre screen with album art and FSD's view of the road.

**Builder's calls, open to change:** everything below that is not in those two lists.

## Goals

- Left alone for 30 minutes in FSD, it never crashes, gets stuck, leaves its lane without signalling, or shows a hole in the world.
- 60fps on Medium on a base M3 in a 1440x900 window, with resolution scaling allowed down to 0.6.
- Every turn reads clearly from behind: blinker, slow down, turn, blinker off, pull away.

## Not doing

Scoring, damage, pedestrians, multiplayer, mobile, a WebGL fallback, visuals that react to the music, Spotify's web API, real brands, real map or photogrammetry data (generated cities in the style of real ones instead; real street maps could come later), public hosting.

## What would make it a failure

- A city that looks like grey boxes with coloured rectangles stuck on.
- Obvious repetition within a few minutes.
- Self-driving that jerks, wobbles in its lane or hesitates for no reason.
- Neon and bloom so strong that the road can't be read.

## Approaches considered

| Approach | Trade-off |
|---|---|
| Add it to Snow Rally as extra stages | One app, but that code assumes one fixed 3.2km road, snow and a race clock |
| **New app, copying the parts that fit (told to the owner)** | Clean fit; fixes to shared code have to be made twice |
| A looping video-like scene on rails | Cheapest and prettiest per hour, but can't be driven or turn anywhere |

## The drive

- **Driving side:** set by the city: left in Hong Kong and Tokyo, right in Chongqing, New York and San Francisco. The driver's seat is on the side nearer the middle of the road.
- **Empty streets (default):** no moving traffic, but the city looks lived in: lit shops and windows, parked cars, signs, steam. Traffic lights mostly turn green as you come up to them, so you still stop now and then. A "Light traffic" setting adds other cars.
- **FSD on (default):** the car drives itself. It keeps its lane, obeys limits and traffic lights, and keeps a gap. After 25 to 60 seconds of going straight on it picks a turn it can make, signals at least 3 seconds before slowing, turns at 15 to 25km/h, and the blinker cancels once it is straight again.
- **Taking over:** F switches FSD on and off. Steering or braking also switches it off, with a soft chime. Switching it on brings the car smoothly back to the nearest lane from wherever it is.
- **Speeds:** city 50km/h with 60 on avenues; roadtrip 50 to 100km/h by the bend.
- **Comfort limits for FSD:** acceleration up to 2 m/s², braking up to 2.5 m/s² outside emergencies, sideways up to 2.5 m/s².
- **Stuck or off the road:** R puts the car back in the nearest lane. In FSD this happens by itself after 10 seconds stopped with nothing in the way.

### Controls

| Action | Key |
|---|---|
| Throttle / brake | W S or up / down |
| Steer | A D or left / right |
| Indicate left / right | Q / E |
| FSD on or off | F |
| Camera | C |
| Back to the lane | R |
| Music: play or pause, previous, next | Space, comma, full stop |
| Pause / mute the car / hide interface | Esc / M / H |

## The cities

Five styles, picked on the start screen, each a set of parameters over the same generator. Built in this order, each finished before the next:

| Style | What makes it itself |
|---|---|
| Hong Kong | Narrow streets walled by tall, thin old blocks; big signs stacked out over the road; air conditioners, bamboo scaffolding, footbridges, green and red neon |
| Tokyo | Tight side streets off wide avenues; vertical sign stacks on every building, big screens, vending machines, overhead cables, railway overhead |
| Chongqing | Huge towers with lines of light on their edges, layered expressways and flyovers, haze, a river with a lit bridge |
| New York | Long straight avenues and a strict grid, brick walk-ups with fire escapes, water tanks, steam from the street, glass towers beyond |
| San Francisco | Steep streets with crests, bay-window houses in rows, cable-car tracks and wires, fog, a red suspension bridge in the distance |

Streets, blocks and shops are invented. City character and a distant skyline may be recognisable. Sign text is in the city's own language, using fonts already on the Mac, with invented and checked harmless wording. San Francisco comes last because its hills need a different reflection method from flat streets.

## The city

An endless seeded grid, built in blocks around the car and dropped behind it. Block sizes vary, some avenues are wider, and districts change the mood every kilometre or so: neon entertainment streets, office towers, quiet low-rise with corner shops, an elevated railway or expressway overhead. The ground is flat.

- **Wet roads** that mirror the neon, with puddles, using a planar reflection at reduced resolution.
- **Neon signs:** vertical and horizontal signs, tube outlines, arrows and shop fronts, in several colours, a few of them flickering. Invented names only. Each throws coloured light onto the wall and pavement near it.
- **Windows** lit unevenly, with some depth behind the glass. Street lamps, traffic lights, shutters, awnings, vending machines, cables, parked cars, steam from grates.
- **Night sky** with a dim city glow. Never pure black.
- **At most four real lights**, one casting shadows. The rest is emissive surfaces plus light worked out in the shaders.

## The roadtrip

**Added by the owner on 29 Dec:** national parks like Banff, or anywhere with a good mix of straight and winding roads.

One endless road through changing country, each part in the spirit of somewhere real, in this order of building:

| Landscape | Road and look |
|---|---|
| Rockies park (Banff, first and the default start) | Long valley straights with huge snow-capped peaks ahead, then sweeping bends beside turquoise lakes and rivers; spruce forest, wildlife crossings over the road, stars and a faint aurora at night |
| Coast | A Californian cliff road: constant bends, sea on one side, arched bridges |
| Desert | Red rock towers, dead-straight kilometres, then a canyon of bends |
| Mountain pass | Japanese: hairpins, cedars, guard rails, small lit towns, tunnels |
| Karst | Southern China: terraced hills, steep green peaks, river mist |

**Road rhythm:** straights of 0.6 to 2.5km alternate with winding stretches of 1 to 3km, about half the distance each. Straights run at 90 to 100km/h, winding parts at 50 to 80, and FSD slows smoothly for each bend. Peaks and other landmarks are placed to stand at the end of straights. Driving side follows the landscape's country and changes only at a junction, where the road itself crosses over. The start screen can begin in any landscape, and stay in it or travel through all.

They blend over a few hundred metres each, and other traffic is off by default here too. It starts in late afternoon and runs slowly through sunset, night and dawn, one full cycle every 20 minutes; T holds or releases the time. Every 2 to 4 minutes there is a junction where the car signals and turns onto another road. It also overtakes slower traffic, signalling both ways. Lit farmhouses, petrol stations, road signs, power lines, distant towns after dark.

## Music

- The Vite server, in both `dev` and `preview`, answers `GET /music`, `GET /music/art`, `POST /music/toggle`, `/music/next`, `/music/previous`, `/music/open` and `/music/play` (`{uri}`). It runs fixed AppleScript through `execFile('osascript', …)`.
- `GET /music` returns `{available, running, playing, title, artist, album, art, position, duration}`. It never launches Spotify by itself; only `/music/open` and `/music/play` do.
- `/music/play` accepts `spotify:` URIs and `open.spotify.com` links for tracks, albums, playlists and artists, checked against a strict pattern. Nothing from a request is ever put into a script as text; it is passed as an argument.
- The server listens on 127.0.0.1 only, and music requests are refused unless Host is a loopback address and, on POST, Origin matches it.
- The interface shows a small card in a corner: art, title, artist, previous, play or pause, next. If Spotify is closed it offers to open it. If macOS has refused permission it says where to allow it. If there is no helper the card is hidden.

## Interface

A start screen over the moving scene: City or Roadtrip, drive yourself or FSD, quality. While driving: speed, limit, FSD state, blinkers, and the next turn, kept small and at the edges. It fades after 6 seconds without input and comes back on any key or mouse movement.

---

# Part 2: Implementation plan

## Global Constraints

- `three` pinned to exactly `0.188.0`. Runtime dependencies: `three` only.
- Files in `src/drive/` never import `three` or touch the DOM.
- Units are metres, seconds, radians. Y is up. Heading 0 points along +Z.
- Random numbers only through `makeRng(seed)`; no `Math.random()` in world or texture code.
- No image or font files; all textures and signs are generated in code, with system fonts for sign text. No real brands or people.
- WebGPU only, with a plain message naming browsers that work. Every loading or error state has a way out.
- Interface: load the `anti-vibecode` skill first. Flat buttons, inline SVG icons, no icon webfont, no em dashes, no teaser lines.
- TSL and WebGPU APIs move quickly. Read the source in `node_modules/three` before using a node; don't write from memory.
- `window.__drive` exposes `{ state, renderer, effects, setInput, teleport, setFsd, timeScale }` for testing.
- Nothing is pushed, hosted or published. `~/snow-rally` is read-only for this plan.

## Review Focus

1. **Running for hours:** chunks, traffic and textures are freed; memory settles; positions stay precise far from the origin. (Tasks 1, 5)
2. **FSD switched on at a bad moment** (facing the wrong way, on the pavement, mid-junction, at speed): recovers without teleporting unless stuck. (Task 2)
3. **Tab hidden for a while, then shown:** no time jump, no traffic pile-up. (Task 5)
4. **Spotify closed, showing an advert, playing a podcast or local file, or permission refused:** the card stays correct and driving never stutters. (Task 3)
5. **A page on another site sending requests to the music helper:** refused. (Task 3)

## Shared shapes

```
Segment  {id: string, points: [{x, y, z, heading, s}], length, limit,      // limit in m/s; points at most 2m apart
          kind: 'lane' | 'junction', turn: 'left' | 'right' | 'straight',
          next: string[],                                                  // segment ids
          beside: {left: string|null, right: string|null},                 // same-direction lanes only
          light: string | null}                                            // the traffic light at its end
Network  {start(): {id, s}, segment(id): Segment, nearest(x, z, heading?): {id, s, offset},
          lightState(lightId, time): 'green' | 'amber' | 'red',            // only reads: asking about any time changes nothing
          requestGreen(lightId, eta, time): void}                          // the player's car asks once per light, as it passes the stop line before
CarState {x, y, z, heading, pitch, roll, speed, steer, wheelSpin, brake, indicator: 'left'|'right'|null}
Controls {throttle: 0..1, brake: 0..1, steer: -1..1 (positive is right), indicator, reverse?: the planner always gives it; the car then backs up only if it is true}
```

Segment ids carry their grid or section coordinates, so any segment can be rebuilt from the seed without neighbours being loaded.

## Tasks

### Task 1: Scaffold and city roads

**Files:** `package.json`, `vite.config.js`, `index.html`, `.gitignore`, `src/drive/rng.js`, `src/drive/noise.js`, `src/drive/cityPlan.js`, `src/drive/cityNetwork.js`; tests for each.

**Produces:** `STYLES` (`{id, name, side: 'left'|'right', …street and block parameters}`) and `createCityPlan(seed, styleId)` with `streetX(i)`, `streetZ(j)` (centre, half width, lanes each way, one of the two avenue classes), `block(i, j)` (`{x0, z0, x1, z1, district, seed}`), `district(x, z)`. `createCityNetwork(plan): Network`.

- [ ] Copy `rng.js` and `noise.js` with their tests. Install three, vite, vitest at Snow Rally's versions.
- [ ] Tests first: the same seed gives the same city; every segment's `next` exists and starts where it ends (within 1cm and 1 degree); `limit` obeys the sideways comfort limit on junction curves; lanes keep to the style's side; no dead ends within 200 random walks of 50 junctions; crossing directions are never green together, with amber 3s and at least 1s of all red; `nearest` is right on 1,000 random points and takes under 0.1ms on average; coordinates 100km out behave the same.
- [ ] Commit.

### Task 2: Car and self-driving

**Files:** `src/drive/car.js`, `src/drive/planner.js`, `src/drive/traffic.js`; tests.

**Produces:** `createCar(heightAt?): {state, step(controls, dt), reset(place)}`; `createPlanner(network, {seed}): {update(dt, time, carState, others): Controls, route: Segment[], nextTurn: {turn, distance}|null, engage(carState), reason: string}`; `createTraffic(network, {seed, count}): {cars: CarState[], update(dt, time, player)}`.

- [ ] A calm road car: a bicycle model with smoothed steering, weight transfer shown as pitch and roll, no drifting. Fixed 120Hz step.
- [ ] Tests first: 30 simulated minutes on 20 seeds with traffic: no contact, no red light run, lane offset under 0.35m outside turns and lane changes, comfort limits kept, the blinker on at least 3s before slowing for every turn and off within 2s after, turns 25 to 60s of driving apart (waiting at lights not counted). `engage` from 200 awkward poses is back in a lane within 15s. Traffic never blocks a junction for more than 30s.
- [ ] Commit.

### Task 3: Spotify helper and card

**Files:** `server/music.js` (Vite plugin), `server/spotify.js`, `src/ui/music.js`; tests.

- [ ] Tests first, with `osascript` replaced by a stand-in: parsing, closed app, advert, podcast, local file with no art, titles with quotes, newlines and emoji, permission refused (error -1743), timeouts at 3s, URI and link checks, refusals for a foreign Host or Origin.
- [ ] `/music/art` fetches only from `https://i.scdn.co/`, refuses redirects elsewhere, and caps size at 2MB.
- [ ] The card polls every 2s while visible, moves the progress on by itself between polls, and stops when the tab is hidden.
- [ ] Commit.

### Task 4: City look

**Files:** `src/render/*` (renderer, loop, textures, materials, post, effects and carModel adapted from Snow Rally), `src/render/city/*` (streets, buildings, neon, props, lights, reflection, sky), `src/main.js`.

- [ ] Hong Kong only in this task. Everything that makes a style is data or a named module, so that Task 4b adds cities without rewriting it.
- [ ] The car in street trim: no number panels, lamp pods, roof vent or mudflaps; working headlights, brake lights and indicators.
- [ ] Streets, buildings, neon, props, wet reflection and sky as in "The city", streamed in blocks with no visible popping and no frame over 33ms from building a block.
- [ ] A fly-through camera on `?fly`. Judge screenshots in every district critically against "What would make it a failure".
- [ ] Commit per part.

### Task 4b: The other cities

After Task 5 is approved with Hong Kong; Tokyo first, then Task 4c, then the rest. One commit and review per city: Tokyo, Chongqing, New York, San Francisco.

- [ ] Each is told apart from the others at a glance in a still with no interface. San Francisco adds `heightAt` to the city network, with gradients up to 17%, and replaces the planar reflection there.

### Task 4c: Closer to a photograph

Added by the owner on 30 Dec, from written feedback on Tokyo. Direction: **photorealistic Tokyo street photography meets cinematic driving simulator.** It applies to every city and comes before the next one is built. Keep the composition: the red car from behind, the road running to a vanishing point. Where this differs from "The city" above, this wins: colour is more restrained, above all in pinks and blues.

Not everything everywhere: vary it by street, from the seed. Realism also comes from what is not shown clearly. Distant buildings lose detail, lights bloom, dark corners stay dark.

**Part 1: light, road, air and camera**

- [ ] **Wet asphalt:** reflections broken into irregular patches by the texture of the road, blurrier with distance, with puddles of different sizes between damp and nearly dry asphalt. Worn lane paint, patches, cracks, manhole covers, drains. Uneven paving with puddles.
- [ ] **Reflection follows the source:** a bright red sign gives a strong red reflection, a dim blue one hardly shows.
- [ ] **Neon as light:** signs differ in brightness and colour temperature, spill onto walls, cars and pavements near them, and bloom. White headlights and warm shops against the neon. No street looks seen through one colour filter: paint, poles and white cars stay near their own colour except beside a strong sign. Dark corners between.
- [ ] **Rain and air:** fine rain, seen mainly where light catches it, and mist that deepens with distance.
- [ ] **Camera:** 35mm equivalent (about 38 degrees vertical), moved back so the car keeps its size. Slightly underexposed, highlights kept. Very slight softness in the distance. More restrained saturation.
- [ ] **Contact shadows** under cars, buildings and street furniture. Cleaner edges on signs, vehicles and road paint. Finer road, wall and vehicle textures.

**Part 2: buildings, signs, vehicles and street life**

- [ ] **Buildings:** balconies, compressors, ducts, drainpipes, conduits, wiring, awnings, recessed entrances, uneven shopfronts; concrete, glass, metal, tile and weathered paint; less uniform heights and fronts; dirt, water stains and ageing around windows. Curtains, reflections and silhouettes in windows.
- [ ] **Signs:** three-dimensional boxes with depth, backlit acrylic, separate LEDs, sides and fixings; some partly hidden, dim, dead, ageing or flickering. Correct characters and realistic layouts.
- [ ] **The red car and other vehicles:** smoother bodies and better proportions, reflections that follow the curves, tail lights with separate elements, glass with a dark interior, tyre and wheel detail, water droplets on rear glass and body. Japanese taxis, kei cars, delivery vans and lorries, with invented liveries.
- [ ] **Street:** vending machines, bicycles, bins, umbrellas in stands.
- [ ] **People and distant traffic:** the owner asked for empty streets on 29 Dec, so these come with "Light traffic" and not with "Empty": a few people with umbrellas on the pavements, away from the camera, and headlights far off.

Both parts: Medium stays at or below 16.7ms median at 1440x900; Low and High scale the new effects. Hong Kong gets the same treatment and keeps its own character.

### Task 5: City drive

**Files:** `src/main.js`, `src/render/camera.js`, `src/render/trafficCars.js`, `src/input.js`, `src/audio.js`, `src/ui/*`

- [ ] Wire car, planner, traffic, lights, controls, chase camera, start screen, driving display and music card. The camera looks slightly into turns.
- [ ] Quiet engine, tyre and rain-wet road sound, blinker tick, FSD chimes, all well under the music.
- [ ] Re-centre the world on the car as it travels. Run 30 minutes at speed in a browser: memory settles, no errors, no holes.
- [ ] Commit.

### Task 6: Roadtrip roads and land

**Files:** `src/drive/tripPlan.js`, `src/drive/tripNetwork.js`, `src/drive/land.js`; tests.

- [ ] The road rhythm above, tested over 100km on 20 seeds: share of straight and winding, lengths, bend speeds within the comfort limits.
- [ ] An endless road as a `Network`, with junctions every 2 to 4 minutes, overtaking lanes, and `heightAt(x, z)`. Tests as in Task 1, plus gradient under 7%, no self-crossing without a junction, and the planner's 30-minute test with overtaking.
- [ ] Commit.

### Task 7: Roadtrip look and drive

**Files:** `src/render/trip/*`, wiring.

- [ ] Rockies park first, finished and approved, then the other four landscapes, one commit and review each. The day cycle, traffic, roadside details, T to hold the time. Switching between City and Roadtrip from the start screen.
- [ ] Commit per part.

### Task 8: Inside view

**Files:** `src/render/cabin.js`, `src/render/cabinScreen.js`, `src/render/camera.js`

- [ ] Dashboard, wheel that follows the steering, instruments, mirrors, seats and pillars; the centre screen shows album art, track, progress, and FSD's view: lanes, planned path, nearby cars, lights and the next turn. C cycles behind, inside, and low at the front wheel.
- [ ] City light moves across the cabin. Speed and road stay readable.
- [ ] Commit.

### Task 9: Tuning, performance and release build

- [ ] Frame times on Medium at 1440x900 over 5 minutes of each scene and camera: median at or under 16.7ms, 95th percentile at or under 22ms. Report the real numbers.
- [ ] 30 minutes of FSD in each scene in the built version with `vite preview`. README covers running, controls, music and its permission prompt.
- [ ] Commit.
