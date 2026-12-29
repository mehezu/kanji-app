# Kigumi: notes for whoever changes it next

A personal Android app that studies the owner's WaniKani items. The app sets review dates; WaniKani is told about lessons and about reviews it is ready for.

## Shipping a change
1. Edit `web/src`. Run `cd web && npm ci && npm test`.
2. `scripts/release.sh "One plain sentence about what changed."`
3. Commit and push to `main`. The phone fetches `release/latest.json` when the app opens, checks the SHA-256, and swaps the new version in at the next start. If it fails to start twice, the phone goes back by itself.

Only if `android/` changed: `ANDROID_HOME=... KIGUMI_KEYS=... scripts/release.sh "..." --shell`. The owner then gets an Install button in the app.
- It **must** be signed with the owner's existing key (`kigumi.keystore` and `password.txt`, in the zip they were given). With another key Android refuses the update, and reinstalling would erase their data. Ask for the zip. Never make a new key, never commit it.
- If the web code starts using a new `window.Native` method, set `android/min-shell` to the shell version that has it.
- Build tools: Android `platforms;android-35`, `build-tools;35.0.0` from dl.google.com, and JDK 17+. No Gradle.

## Rules that protect the owner
- Never commit WaniKani content, a token, a backup or the signing key. This repo is public.
- The token stays in `Net.java`, encrypted, and goes only to api.wanikani.com. The page can't read it.
- Don't rename the package, the database, or the stores in `db.js`. Card fields are saved data: add, don't repurpose. If a shape must change, migrate in `openDb` and test on an old backup.
- Never send WaniKani an answer the owner didn't give.

## Where things are
- `web/src/srs.js` timing: FSRS-7, next-day check for new items, load spreading, `tune` (personal factor), `seed` (first import)
- `web/src/study.js` queue, daily limits, unlocks, grading, undo, stats
- `web/src/sync.js` WaniKani sync. Results wait in the `op` store until confirmed; after an unclear failure it looks before resending
- `web/src/ui` screens (Preact), `web/src/boot.js` start-up, backup, updates
- `android/src` the shell: storage (`Store`), network (`Net`), updates (`Updater`), reminder
- `web/test/mock-wk.mjs` a strict fake WaniKani. `node test/server-main.mjs` + `node build.mjs dist-dev --dev` runs the app in a browser at :8123 (fonts from `/tmp/fonts`, made by `node fonts.mjs /tmp/fonts`). Demo token: 12345678-1234-1234-1234-123456789012

## Card fields
`s f d` memory (stability, fast stability, difficulty), `last due iv` times in ms and gap in days, `st` learned on, `reps laps`, `re` missed and not yet recovered, `pm pr` wrong counts not yet sent, `wk` WaniKani stage last seen, `burn`, `sus` paused.

## WaniKani limits worth remembering
60 requests a minute. A review is accepted only when `available_at` has passed, and `created_at` must be later than it. Lessons can start only once unlocked. Review history isn't available.

## Testing the Android side without a phone
A software emulator works, slowly: `ANDROID_I_WANT_MY_TCG=yes emulator -avd ... -no-window -accel off` with `system-images;android-30;default;x86_64`. Build a copy with the hosts in `Net.java` and `Updater.java` pointed at a local server (10.0.2.2) running `mock-wk.mjs`, and a longer start-up watchdog.

## Browser demo
`cd web && node preview/build.mjs <outdir>` builds the demo as a normal web page (made-up items, no sync) for looking at the app on a computer.
