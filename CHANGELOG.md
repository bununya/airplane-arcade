# Changelog

## 2.4.4

- Reduced rocket blast damage and visual particle spread so nearby players are not eliminated from across a large part of the arena. Players who shoot down a rocket are only caught in the blast when they are within its radius.
- Gave Hard Survival bots their random power-ups on the initial wave as well as later waves.
- Updated the rocket blast regression expectations for the tighter radius and close-range self-damage.

## 2.4.3

- Survival teams now start each wave facing the opposing spawn group, and respawns face living opponents.
- Solo play accepts Space, either Shift key, or Enter to shoot without changing the displayed WASD + Q control label.
- Added engine and Electron checks for Survival facing and solo alternate shooting.

## 2.4.2

- Changed Play and Play Again to a soft green accent while keeping the blue-tinted interface elsewhere.
- Kept movement keys pressed through automatic round countdowns, captured gameplay keys even when a game button briefly has focus, and stopped Tab from cycling through HUD controls during play.
- Made bots use their three-shot spread more often and at a slightly longer engagement distance.
- Made rockets detonate on their first valid enemy bullet hit.
- Made the player who shoots down a rocket get caught in its blast, while preserving rocket-owner and teammate immunity.
- Made homing rockets turn more slowly and aim farther behind and to the side, giving targets a better chance to evade them.
- Replaced Survival's bottom kill tally with the current wave number.
- Added regression coverage for the Play color, preserved blue mode selection, button-focused movement input, Tab behavior, rocket hits/blasts/tracking, and the Survival wave indicator.

## 2.4.1

- Kept matches paused when the player had paused them before switching away from the window; returning restores focus to Continue, while focus-loss pauses still resume automatically.
- Let native fullscreen startup settle before pausing on blur, while still pausing if the window remains unfocused and cancelling the pending pause if focus returns.
- Kept teammate colors matched while automatically separating player colors when switching back to free-for-all.
- Replaced the bright blue playfield frame with a subtle slate focus cue, keeping keyboard focus visible on the game and controls.
- Added regressions for startup blur, manual-pause focus, mode-based colors, and the subtle game-canvas focus cue; completed 90-second solo Flag Capture and 180-second 24-bot Battle soaks.

## 2.4.0

- Unified the setup, settings, pause, and results screens around a cleaner charcoal-and-blue visual style with more consistent buttons, selected states, and focus cues.
- Made setup adapt to shorter and narrower windows: long settings scroll inside their panel, the Play action stays in reach, and the selected mode tab scrolls into view.
- Rendered the arena, setup preview, and results tank portraits at high-DPI resolution for sharper lines on Retina and other dense displays.
- Made the results screen easier to read in busy matches: hid duplicate live controls and scores, compacted crowded player cards, distinguished human players from bots, and kept the winner label aligned with the winning card.
- Kept keyboard and screen-reader focus inside pause and results dialogs; recovery now focuses an available action when the display cannot restart yet.
- Improved player identification in Survival and respawn callouts, and reset setup scrolling when switching between modes.
- Added accessible live update status and regression checks for the current app version, download progress, transfer details, and ready-to-install state.
- Expanded Electron coverage for narrow-window layouts, modal keyboard behavior, high-DPI rendering, update status, and a two-minute 24-bot match soak.

## 2.3.0

- Added Practice mode for Battle, Survival, Gladiator, Flag Capture, Soul Hunter, and Payload, with no bots unless the player adds stationary targets in the match.
- Added a Practice panel for granting power-ups, adding up to 12 stationary targets, and clearing targets.
- Added Bullet Dodge practice, with aimed shots spawning near the local players and a configurable rate from 1 to 12 bullets per second.
- Added Hard Survival for Solo, Duos, and Trios. Each wave has twice the usual bot count and each bot receives a random power-up; Hard waves can reach 48 bots.
- Made rocket detonations damage every nearby opponent on wall or tank impact, while protecting the shooter and teammates; shields still absorb one blast.
- Added regression checks for rocket splash targets and Hard Survival counts, plus Electron soak coverage for Practice and all three Hard Survival team sizes.

## 2.2.9

- Made rockets take two enemy projectile hits to destroy: the first hit adds a smoke trail, and the second explodes the rocket.
- Prevented a rocket's shooter and teammates from damaging it with their own projectiles.

## 2.2.8

- Kept the volume slider in sync when M restores sound from a saved zero-volume setting.

## 2.2.7

- Avoided saving setup preferences on clicks in the live arena, keeping mouse-fire gameplay free of unrelated local-storage writes.
- Added screen-reader shortcut metadata for in-game pause and mute controls, and clarified the pause hint on the game canvas.
- Tightened bot firing tolerance slightly in Flag Capture, Payload, and Soul Hunter while leaving Battle unchanged.

## 2.2.6

- Added P to pause or resume a match and M to mute or restore sound.
- Made the mute toggle restore sound at a comfortable level when saved volume is zero.
- Added shortcut hints to the pause and sound controls' accessible labels and tooltips.

## 2.2.5

- Enlarged the square Gladiator capture zone by 20% in each direction.

## 2.2.4

- Labeled end-card entries as PLAYER or BOT so local players are easy to distinguish from computer opponents.
- Added a saved Soul Weight slider to adjust the movement penalty for each carried soul.
- Changed Payload speed to a 50%–150% slider; 100% now matches the previous 150% setting, including migration of saved preferences.
- Made Gladiator's +5 score popups stay visible longer and read more clearly.
- Improved Flag Capture bot defense and objective focus, and moved Payload bots closer to the cart while making them challenge nearby opponents.
- Improved Soul Hunter bots' scoring discipline: they bank sooner and favor hunting opponents carrying more souls.

## 2.2.3

- Fixed Payload to use the same full 4v4 arena for Solo, Duos, Trios, and Squads.
- Replaced the curved Payload route with two squared 90-degree switchback layouts; each layout can be reflected or inverted for fresh orientations while keeping the two team starts opposite each other.
- Added a saved Payload speed slider, adjustable from 50% to 200%, without changing the per-player escort bonus.
- Made bots attempt a legal wall-bank shot whenever a target is hidden behind walls; shots still obey normal ricochet and collision rules.
- Removed the dark outlines from standard, mini, shotgun, and rocket projectiles.
- Turned the results-screen tanks to face right while keeping the in-game model and player colors.
- Enlarged the square Gladiator hill by about 10% while keeping its shape and control rules.
- Prevented the brief fullscreen transition blur from automatically pausing a newly started match.
- Added regression coverage for fixed Payload dimensions, route shape and mirroring, configurable cart speed, and blocked-line bank shots.

## 2.2.2

- Made the Windows gameplay soak run its game window in the foreground so frame throttling cannot make bot tests report false failures.
- Added a solo Flag Capture soak assertion that confirms a bot can complete a capture on Windows before release.
- Added a release check that verifies the installer, blockmap, and auto-update manifest are all present before a build is marked successful.

## 2.2.1

- Reworked Payload to use Tanks' alternating gray tiles and standard wall style instead of a separate mine-themed arena.
- Replaced the straight route with a long, smooth switchback that bends around the two-entry central keep and spans the map.
- Carved the route through the tile grid so tanks can move along it without hitting walls hidden beneath the track.
- Replaced the minecart and mine doors with a glowing control ring, a moving crown medallion, and compact team-colored endpoints.
- Changed Payload control so a 3–1 majority moves the crown for the larger team; a tie or an empty ring stops it.
- Kept the escort speed bonus tied to the number of teammates inside the ring.
- Fixed Flag Capture Solo so one local player can face a bot instead of being silently converted into two local players.
- Let Flag Capture and Payload use up to three local players, with bots filling every remaining team slot.
- Made Flag Capture defenders patrol farther forward when their team advances and retreat toward the flag when pressure approaches.
- Assigned a defender even when a team has only one bot alongside a local teammate.
- Shortened and reduced the chance of Flag Capture group waits so attackers reach the enemy flag sooner.
- In solo Flag Capture, bots now keep the enemy flag as their main objective unless their own flag needs defending.
- Moved Payload team starts outside the starting crown's control ring.
- Added a saved switch for tank-colored bullets while keeping dark gray as the default.
- Made lasers pierce through opponents to their shown range; each tank is hit once, and shields still absorb one hit.
- Changed the default reload time from 3.0 to 2.0 seconds.
- Moved the live timer beneath the game name in the top bar and hid it in untimed modes.
- Changed result portraits to face down toward the player and label local players P1, P2, and P3.
- Added a restart-and-home recovery dialog for rendering errors and lost canvas contexts.
- Stopped the animation loop while paused and restarted it on resume to avoid idle frame work.
- Returned keyboard focus to Settings navigation and setup after closing Settings or leaving a match.
- Added accessible names to score values and the recovery dialog.
- Avoided rewriting unchanged score, progress, and timer text every animation frame.
- Replaced per-frame temporary arrays and sorting in bots' low-ammo target selection with a single nearest-enemy scan.
- Added regression coverage for majority control, safe Payload spawns, curved route geometry, Flag Capture bot objective behavior, colored bullets, laser piercing, timer placement, recovery actions, and solo bot captures.

## 2.2.0

- Added Payload, a two-team escort mode with Solo, Duos, Trios, and Squad formats; bots fill open team slots.
- Built a dark mine arena with a two-entry central keep, a straight rail route, crystal mines at either end, and clear corner spawn markers.
- Added a crystal cart with a softly animated capture ring that follows its position and takes the controlling team's color.
- The cart stops when nobody is escorting it or both teams contest it; each teammate in the ring increases its speed by 25%.
- Added team progress cards, a delivery win condition, and per-player escort-time and takedown stats.
- Updated bots to escort the cart or fight nearby threats, and included Payload in spawn protection and respawn settings.
- Power-up spawn frequency now increases by 2% per participant; objective modes also receive the requested 33% spawn boost.
- Added varied, seeded map layouts and kept the setup preview on the same layout that starts the match; returning home rolls a fresh layout.
- Made Survival maps less dense while keeping their routes connected, and broadened the layout presets for other modes.
- Improved Flag Capture bots with group rallies, better defender positioning, and safer decisions around the opposing base.
- Improved Gladiator bots' target selection when an opponent controls the hill.
- Improved Soul Hunter bots' banking decisions when carrying souls, under pressure, or low on ammunition.
- Bots now retreat toward safer ground while reloading in every mode.
- Match-end tank portraits now use the actual in-game tank drawing; crowded matches use compact result cards.
- Particle limits scale with player count to keep large matches smoother.
- Added saved sliders for tank movement speed, flag-carrier speed, and Speed power-up strength; the default boost remains 25% for 8 seconds.
- Added visible default-value ticks to every Settings slider and a one-click reset for gameplay settings.
- Expanded map, Payload rules, spawn, and Electron gameplay soak coverage; fixed a renderer crash found during the 24-bot soak.

## 2.1.10

- Replaced the top-down tank icons on the match results screen with front-facing, color-matched tank portraits inspired by the reference.
- Enlarged the portraits and removed the floor-like base so the tanks stand out above each player's results.
- Added saved Settings sliders for respawn delay (0.5–5 seconds) and spawn protection (0–5 seconds) in respawn modes.
- Expanded the Soul Hunter duo arena slightly to give its four corner bases more room.

## 2.1.9

- Added a reload-time slider from 0.1 to 5 seconds and a switch for the cooldown between shots.
- Rapid Fire now halves both the shot cooldown and reload duration.
- Result cards show each player's own points or rounds, and each player's flag capture count; refreshed the tank icons and removed the ground shadow behind them.
- Changed result and pause menu buttons to say “BACK TO HOME.”

## 2.1.8

- Added a persistent reload-speed setting and a switch for the cooldown between shots.
- Rapid Fire now doubles both firing speed and reload speed while active.

## 2.1.7

- Added more walls to Flag Capture while keeping its routes connected and the center open.
- Flag carriers now move 15% slower.
- Moved Soul Hunter Duos bases to the four map corners and kept Free-for-All bases at least one grid cell apart, expanding the map when needed.
- Enlarged match-end stats and removed bot entries from Survival results.

## 2.1.6

- Flag carriers move 25% slower, giving defenders more time to intercept them.
- Flag Capture bots now post a defender in larger teams and react when enemies approach their flag; solo bots still attack unless their base is threatened.
- Removed the triangular footer accent from the match result cards.

## 2.1.5

- Soul Hunter's solo and Duos soul banks now spread into the map's far corners.
- Flag Capture now offers Solo (1v1), Duos (2v2), Trios (3v3), and Squad (4v4); bots fill the teams around local players.
- Simplified match result cards to spotlight each tank, its score, kills, and the mode-specific result.

## 2.1.4

- Spread four-team Soul Hunter bases into a slightly wider rectangle and gave the floating soul followers a roomier two-row layout.

## 2.1.3

- Soul Hunter's ghost followers now float in a loose, bobbing fan behind each tank instead of lining up in a narrow trail.

## 2.1.2

- Soul Hunter's four-team Duos and Trios now spawn around a centered square, with open pockets and equal spacing between each team's base.

## 2.1.1

- Updated the repository description, package metadata, and license credit to match the current Tanks game and its creator.
- Moved app data to a Tanks folder, migrating existing local records and settings on first launch.
- Kept the Windows installer upgrade identity so existing installations can update in place.

## 2.1.0

- Flag Capture is now a focused 1v1 mode: steal the opposing flag and return it to your base. A bot fills the opponent slot for solo players.
- Added separate team-colored home flags, flag-run bot priorities, safe open base pockets, and automatic flag returns when a carrier is eliminated.
- Soul Hunter now keeps each player's spawn flag clear, trails soul ghosts behind the tank, and displays carried soul counts overhead. Each carried soul reduces movement speed by 5%.
- Gladiator shows subtle floating +5 score particles, and objective team bases have more room around their spawns.
- Removed the persistent mode/status line from matches while keeping the timer for timed modes.
- Rebuilt match results as colored player cards with tank art, score, kills, deaths, time, and mode stats.
- Added a creator credit in Settings.

## 2.0.9

- Added Soul Hunter, a timed free-for-all or Duos mode with carried souls, kill transfers, respawns, colored home flags, and banked-point scoring.
- Added glowing mini-tank ghost followers and soul transfer/banking particles.
- Renamed King of the Hill to Gladiator and Capture the Flag to Flag Capture; removed Soccer from the mode selector.
- Opened Survival mazes slightly by reducing internal wall density.
- Power-up spawn frequency now scales by 1% per player or bot.

## 2.0.8

- Reworked the soccer ball into a rolling honeycomb of projected hexagonal panels.
- Soccer match results now name the winning team by its selected color.
- Shooting the soccer ball gives it a stronger impulse, and goalkeepers make occasional short advances when the ball is in the far half.
- Bots occasionally line up a single ricochet shot at a target behind a wall.
- A shot can never eliminate its original shooter, even after a ricochet or shield deflection.
- Power-up spawn timing gets 0.5% faster per player or bot in the match.

## 2.0.7

- Pausing now opens a clear Continue or Back to Modes menu.
- Match results use a cleaner winner header, color-highlight the winner, and sort final standings by the mode's score.
- Soccer goalkeepers now keep the first bot on each full team at the mouth of its own goal and track the ball across the opening. They aim at nearby attackers without leaving the goal line to chase them.
- Rebuilt the soccer ball's panel rendering as a rotating sphere, with its surface rolling around the ball's movement axis.
- Added regression checks for fixed Soccer goalkeeper roles, rolling sphere projection, and pause menu actions.

## 2.0.6

- Removed the bot difficulty selector; bots now always use the Hard behavior settings.
- Removed difficulty from saved setup preferences.

## 2.0.5

- Added a real pause/resume button and Escape shortcut for matches.
- Added synthesized shot, hit, pickup, score, and pause sounds with mute and volume controls.
- Saved match setup, bot difficulty, colors, controls, and audio preferences between launches.
- Added Casual, Standard, and Hard bot behavior settings.
- Soccer bots now use a rotating goalkeeper/defender role while teammates attack the ball and opposing goal.
- Bot power-up choices now favor useful weapons and shields, discount duplicates, and avoid selecting a dangerous route when a safer pickup is available.
- Added focused AI regression checks and an Electron test that exercises every mode and soaks a 24-bot Battle match.

## 2.0.4

- Soccer bots line up behind the ball toward the opposing goal and focus on scoring when defenders are not close.
- Bot body pushes and bot bullets cannot send the ball toward their own goal.
- Reworked the soccer ball with stitched hexagon and pentagon panels, shading, and rolling rotation.
- Added regression checks for bot kicks and their scoring approach points.

## 2.0.3

- Rebuilt Soccer as an open pitch with a complete perimeter and team spawns in their two corner areas.
- Swept player pushes against walls, stopped bullet hits from teleporting the ball, and detect goals along fast ball movement.
- Added a classic soccer ball panel pattern, improved recessed color-coded goals with a slightly larger scoring area, and color-named goal announcements.
- After a goal, players and the ball reset to their spawns and center, then play resumes after a quick 3-2-1 kickoff countdown.
- Bots briefly retreat from their current opponent while reloading across all modes.
- Match result screens now let you return to mode selection or play another match in every mode.
- Expanded regression coverage for open Soccer pitches and side-based corner spawns.

## 2.0.2

- Fixed rare disconnected tiles in larger objective mazes by opening the mirrored center seams.
- Cached bot maze routes and short-lived projectile danger maps to reduce repeated work during crowded matches.
- Capped live visual particles, paused matches when the app loses focus, and stopped the animation loop with a recovery prompt after a frame error.
- Reduced repeated HUD DOM updates and guarded input handling for hidden canvases.
- Added automated checks for generated mazes, team spawns, laser range, survival wave sizes, and wall collisions.

## 1.14.1

- Extended the Tanks laser’s range and matching trajectory preview.
- Survival now starts with at least two bots; later waves continue scaling with the human team.
- Made Shields passive, so shield charges remain while another power-up is active. Rapid Fire lasts 12 shots across two magazines, and newly collected weapons take priority over queued Rapid Fire.
- Reserved each power-up target for one bot at a time. Bot teammates in Teams coordinate on a shared enemy and reconsider if that target is much farther away than another.
- In matches with more than eight players, bots use blue tanks while human players keep their selected colors.

## 1.14.0

- Improved Golf rolling with slope-correct gravity and speed-based turf drag, so the ball carries across hills and settles on flatter ground.
- Added small physics steps to prevent fast shots from tunneling through the course and cup.
- Cup capture now depends on approach speed: controlled shots drop in while overly fast shots bounce off the lip.
- Added a live shot-power meter, three course color palettes, and steadily increasing terrain and wind difficulty.

## 1.13.2

- Teams now start together in four evenly spaced corners. Team-to-corner assignments are randomized each round.

## 1.13.1

- Duos and Trios now each have four teams: 2v2v2v2 or 3v3v3v3. Persistent P1/P2/P3 markers identify human players in every mode.

## 1.13.0

- Added a Teams tab with Duos (eight teams of two) and Trios (six teams of three). Choose one to three local players for your team; bots fill your open teammate spots. Teammates share a color and cannot damage each other, and teams spawn together at random points along the arena edge.
- Raised the Survival wave cap to 24 bots and added a number field for up to 24 bots in Battle.

## 1.12.2

- Speed boosts last eight seconds, show a countdown, leave a green exhaust trail, and keep fired bullets slightly faster than the boosted tank.
- Shield pickups collected while shielded add another block and another visible ring.

## 1.12.1

- Added Left Shift, R, and Alt as alternate fire keys for the WASD Tanks controls. The setup dropdown remains labeled WASD + Q.

## 1.12.0

- Changed Tanks controls to WASD + Q and arrows + Space; removed YGHJ controls. A third player can use mouse steering and click-to-fire.
- Bots sometimes retreat while aiming and firing backward. Shots stop at a wall when the cannon muzzle is blocked; rockets home toward a small offset from their target.
- Replaced Double with Rapid Fire, which halves the firing delay until the magazine runs out and reloads. Added Speed, which boosts movement by 25% for the round.
- Made Golf cups smaller and moved them to a more varied spot on the flat end section. Improved slope-driven rolling and stronger bounces that reflect off the landing slope.
- Fixed the fairway edge so grass reaches the cup cleanly, kept transition overlays over the course instead of the HUD, and added drifting clouds and a sinking flag animation after a make.

## 1.11.0

- Rebuilt Golf courses with sharp, angular height changes and a fixed flat cup area near the end of each course.
- Removed water and sand from Golf. The deep square cup sits fully below the fairway, and stronger shots make it easier to reach.
- Improved cup capture so a ball crossing the opening is less likely to skip past it.
- Limited each hole to three shots; missing the cup ends the run. Kept 3/2/1-point scoring and saved high scores.

## 1.10.0

- Reworked Golf course generation with eight varied rolling terrain shapes; water now forms in low valleys and sand appears on flatter landing areas.
- Improved the ball’s bounce, roll, air drag, wind response, and reliable cup capture. The smaller ball leaves a rotating trail, and the cup is deeper with a clear opening.
- Added a solid shot direction arrow, allowed drag-and-release shots to start anywhere on screen, and centered the horizontal wind indicator.
- Changed Golf scenery to blue sky and layered mountains, with rounded green fairways and earthy course layers.
- Moved Survival into the Tanks setup page, simplified its description, added a Tanks description, and fixed Tanks to the Tiny maze that scales with player count.

## 1.9.0

- Added Golf, an endless solo 2D side-view game with random valley courses, sand, water hazards, and changing wind.
- Added drag-back shots, ball trails, sand and ground particles, water splashes, automatic next holes, and 3/2/1-point scoring for one, two, or three strokes.
- Saved the Golf high score between sessions and app updates.

## 1.8.0

- Added a Settings screen with the installed version, live update download progress, manual update checks, and a Restart and install button.
- Added co-op Survival waves with shared bot teams, teammate returns between waves, and saved high scores by team size.
- Changed FFA maze layouts after every eight round wins without resetting scores.
- Let tanks queue pickups; consecutive Double pickups combine into 24 shots, and shields block one shot without timing out.
- Added distinct tank cannons for weapon pickups, tank-color lasers, and shield, laser, shotgun, and railgun elimination effects.
- Made bot decisions and aiming quicker, increased their firing frequency, and added occasional three-shot fan attacks.
- Improved moving-target collision checks so dodging tanks still collide reliably with bullets and lasers.
- Widened the railgun spread slightly.

## 1.7.0

- Slightly slowed tanks and standard shots while keeping shots just faster than tanks across map sizes.
- Improved bot aim with velocity-based leading and a tighter firing window.
- Made bot dodges react sooner while keeping their projectile scan bounded.
- Shortened the power-up spawn interval from 7–22 seconds to 6–18 seconds.

## 1.6.9

- Moved the project’s release and automatic update configuration to the `bununya` GitHub account.
- Added lightweight projectile dodging for bots, using short look-ahead checks and nearby open lanes.
- Prevented bot-fired ricochets from eliminating their shooter, added modest target-leading, and removed blind roaming shots.
- Made bots favor power-ups only when the route is not crowded with live shots; they also sometimes fight or move to an open, safer position.

## 1.6.8

- Added stable GitHub Release checks, background downloads, and install-on-exit updates for the Windows installer.
- Changed the Windows release to an installable setup package so it can update itself.
- Added a GitHub Actions workflow to build and publish tagged releases.
- Removed incoming-bullet dodging from bots to reduce game load; bots still seek power-ups, aim, and avoid their own ricochets.

## 1.6.7

- Removed incoming-bullet dodging from bots.
- Matched movement speed to maze tile size across map choices.
