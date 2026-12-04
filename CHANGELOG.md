# Changelog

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
