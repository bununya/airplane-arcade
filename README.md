# Airplane

Airplane is a local arcade collection for playing together on one computer. It brings quick party rounds and maze battles into a clean, keyboard-friendly Windows app.

## Games

### Timebomb

Pass the bomb by touching the other player before the timer runs out. Choose Flats, Ice, or Lava, adjust the timer, and play consecutive rounds. On Lava, checker tiles fade to reveal dangerous ground beneath them.

### Tanks

Drive through a changing gray maze, ricochet shots off walls, and be the last tank standing. Play with one to three people, add up to four bots, choose a maze size and tank colors, and collect six kinds of power-ups. Tanks move at a consistent pace relative to the maze tiles across map sizes.

### Golf

Play an endless run over randomly generated 2D side-view holes, with rolling hills and a cup notch. Drag back from the ball and release to shoot; sand slows the ball, water adds a penalty stroke, and wind gently changes its flight. Finish a hole in one, two, or three shots to earn three, two, or one point. Your best score stays saved between sessions and updates.

## Get Airplane for Windows

Download the latest **Airplane Windows x64 Setup** from [GitHub Releases](https://github.com/bununya/airplane-arcade/releases/latest), run the installer, and launch Airplane from the Start menu or desktop shortcut.

Installed copies check GitHub Releases when they open, download stable updates in the background, and install them when Airplane closes. The earlier portable EXE cannot update itself; install the Setup package once to move to the automatic update channel.

## Controls

For Timebomb, Player 1 uses WASD and Player 2 uses the arrow keys.

For Tanks, choose controls for each player in setup:

- Player 1: WASD to move, Space to fire
- Player 2: YGHJ to move, N to fire
- Player 3: arrow keys to move, Shift or Enter to fire
- Mouse: steer toward the pointer and click to fire

For Golf, drag backward from the ball and release to take a shot.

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
