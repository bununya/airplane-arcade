Tanks 2.2.2 improves release reliability. Windows gameplay checks keep the game visible so bot and timing tests run at real speed, and the release workflow verifies that the installer and auto-update files were uploaded.

This release includes all Tanks 2.2.1 gameplay and settings updates:

- Payload now uses the standard gray Tanks arena, a curved switchback route, and a moving crown inside the control ring. A 3–1 majority moves it for the larger team; ties and empty rings stop it.
- Flag Capture Solo now works with one local player and one bot. Teams can be filled from up to three local players and bots, and defenders patrol based on their team's position.
- Solo Flag Capture bots now prioritize the enemy flag unless their own flag needs defending. Payload spawns stay clear of the starting control ring.
- Timers sit directly below the game name. Result portraits face the player and use P1/P2/P3 labels.
- Lasers pierce through opponents to their shown range, damaging every tank they cross once. Shields still block one hit. A Settings switch optionally colors bullets to match their tank; dark gray remains the default.
- The default reload time is now 2.0 seconds.
- Paused games use less frame work, recover from canvas/render errors with restart and home actions, and improve keyboard focus and score announcements.
- Expanded regression checks cover Payload majority movement and route geometry, Flag Capture slot filling and defender movement, timer placement, and an extended solo Flag Capture bot soak.

This release also improves bot tactics, expands map variation, makes large result screens easier to read, scales particle load for crowded games, and increases power-up frequency by 2% per participant (plus the objective-mode boost). Settings include tank speed, flag-carrier speed, Speed power-up strength, reload time, shot cooldown, and bullet colors, with default ticks shown on every slider. See CHANGELOG.md for the complete list of changes.

The Windows x64 installer checks for updates automatically. View download progress in Settings and restart when ready to install.
