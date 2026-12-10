# Tanks

Tanks is a local multiplayer tank game for Windows. Choose Battle, Survival, Gladiator, Flag Capture, Soul Hunter, Payload, or Practice, set the player and bot counts, and jump into a match.

## Modes

- **Battle:** Free-for-all, Duos (four teams of two), or Trios (four teams of three). Be the last tank or team standing to earn a point. Battle supports up to 24 bots.
- **Survival:** Keep your human team alive through increasingly difficult waves. Hard mode doubles the bots in Solo, Duos, and Trios; every Hard wave bot has a random power-up. Survival bots are blue, and personal-best waves and takedowns stay saved between sessions and updates.
- **Gladiator:** Choose Solo or Duos across four teams. Respawn after being eliminated; hold the crown zone for 5 points per second and earn 5 points for a takedown.
- **Flag Capture:** Choose Solo (1v1), Duos (2v2), Trios (3v3), or Squad (4v4). Bots fill every open team slot around your local players, including the opponent in a one-player Solo match.
- **Soul Hunter:** Play free-for-all or Duos. Kills add a carried soul, and the killer steals your unbanked souls. Return to your colored flag to bank souls as points before the match timer ends. Each soul slows its carrier by 5%, and the carried count stays visible above the tank.
- **Payload:** Play Solo, Duos, Trios, or Squad. Escort the crown along a winding route across the gray grid arena. The team with more tanks in its ring moves it; a tie or empty ring stops it, and each escort adds 25% speed.
- **Practice:** Start a mode with no bots, grant power-ups, and add stationary targets. Bullet Dodge sends a configurable stream of shots from around the players.

Gladiator and Flag Capture show team scores along the bottom, put teams in separate corners, and open a wide area around their bases and objectives. Timed modes show the remaining time under the game name at the top. Match results use colored cards with front-facing tank portraits labeled P1, P2, and so on, plus scores and kills. Pick the number of local players and bots before each match. Human controls and colors can be selected in setup. Bots always use their hardest behavior. Match setup settings are saved between launches. Settings let you tune tank speed, flag-carrier speed, Speed power-up strength, reload time (2.0 seconds by default), and whether bullets match their tank's color; gold ticks show each slider's default. Lasers pass through opponents to their shown range, while each shield absorbs one hit. Pause with the in-game button or Escape to continue playing or return home; sound effects can be muted or adjusted in Settings. Settings credits @bununya on Discord and GitHub. Your own shots never eliminate you, and power-up spawn frequency increases by 2% per participant, with a further boost in objective modes.

## Get Tanks for Windows

Download **Tanks Windows x64 Setup** from [GitHub Releases](https://github.com/bununya/tanks/releases/latest), run the installer, and launch Tanks from the Start menu or desktop shortcut.

The installed Windows version checks GitHub Releases automatically and downloads stable updates in the background. Open **Settings** to view the version and download progress; choose **Restart and install** when ready. The portable build does not support automatic updates.

## Controls

Choose unique controls in setup:

- **WASD + Q:** W/S drive, A/D turn, Q fires. Left Shift, R, and Alt also fire.
- **Arrows + Space:** Arrow keys drive and turn; Space fires.
- **Mouse + Click:** Tank steers toward the pointer; click fires.
- **In a match:** Press **P** or **Escape** to pause or resume, and **M** to mute or restore sound. If volume was set to zero, restoring sound sets it to 45%.

## Run from source

Requires Node.js 22 or newer and npm.

```sh
npm ci
npm test
npm run test:soak
npm start
```

## Build and publish a Windows release

The GitHub Actions workflow builds a Windows x64 installer and publishes it to Releases when a `v*` version tag is pushed. It checks the installer and updater files are present before reporting success.

```sh
npm version <new-version> --no-git-tag-version
npm test
git add package.json package-lock.json
git commit -m "Release <new-version>"
git tag "v<new-version>"
git push origin main --tags
```

To build the NSIS installer on Windows, run `npm run dist:win`. A portable package can be created with `npm run dist:win:portable`.

## License

MIT. See [LICENSE](LICENSE).
