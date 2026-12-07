# Airplane

Airplane is a local arcade collection for playing together on one computer. It brings quick party rounds and maze battles into a clean, keyboard-friendly Windows app.

## Games

### Timebomb

Pass the bomb by touching the other player before the timer runs out. Choose Flats, Ice, or Lava, adjust the timer, and play consecutive rounds. On Lava, checker tiles fade to reveal dangerous ground beneath them.

### Tanks

Drive through a changing gray maze, ricochet shots off walls, and be the last tank standing. Battle supports up to 24 bots, and Survival starts with at least two bots before growing tougher each wave. Teams has Duos (four teams of two) and Trios (four teams of three); choose one to three local teammates and bots fill any open spots on your team. Bot teammates coordinate attacks, teammates cannot damage each other, and groups spawn together in evenly spaced corners. Matches with more than eight players give bots blue tanks while human players keep their selected colors. Shields are passive; Rapid Fire lasts 12 shots, and other weapons take priority. Persistent P1/P2/P3 markers identify human players in every mode. The Tiny maze scales with the number of players, and Tanks has seven kinds of power-ups.

### Golf

Play an endless run over randomly generated 2D side-view holes with sharp, angular grassy terrain. Courses rotate through three scenic palettes, and the hills and wind grow tougher as you advance. Every hole has a flat landing area and a square, deep cup near the end. Drag back from anywhere on screen and release to shoot; a live power meter and solid direction arrow help you aim, while horizontal wind affects the ball. Slope-aware rolling and speed-sensitive cup physics reward controlled shots. You get three shots per hole: score three points in one shot, two in two shots, or one in three. A missed hole ends the run, and your best score stays saved between sessions and updates.

## Get Airplane for Windows

Download the latest **Airplane Windows x64 Setup** from [GitHub Releases](https://github.com/bununya/airplane-arcade/releases/latest), run the installer, and launch Airplane from the Start menu or desktop shortcut.

Installed copies check GitHub Releases when they open, download stable updates in the background, and install them when Airplane closes. The earlier portable EXE cannot update itself; install the Setup package once to move to the automatic update channel.

## Controls

For Timebomb, Player 1 uses WASD and Player 2 uses the arrow keys.

For Tanks, choose unique controls for each player in setup: WASD to move and Q, Left Shift, R, or Alt to fire, arrow keys to move and Space to fire, or mouse steering with click to fire. The WASD setup option remains labeled “WASD + Q.”

For Golf, drag backward from anywhere on the screen and release to take a shot.

## Run from source

Requires Node.js 22 or newer and npm.

```sh
npm ci
npm start
```

## Build and publish a release

Windows installers are built by GitHub Actions when a `v*` version tag is pushed. The workflow publishes the installer and update metadata to the matching GitHub Release.

```sh
npm version <new-version> --no-git-tag-version
git add package.json package-lock.json
git commit -m "Release <new-version>"
git tag "v<new-version>"
git push origin main --tags
```

To build the NSIS installer locally on Windows, run `npm run dist:win`. The portable package remains available with `npm run dist:win:portable`, but it does not support automatic updates.

## License

MIT. See [LICENSE](LICENSE).
