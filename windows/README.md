# The Windows app

The same app as the browser version, in its own window. `src/main.mjs` is the window, the icon near the clock and the first-start question; the server is the project's own `server/`, unchanged.

| To | Run in this folder |
|---|---|
| Get ready (once) | `npm install` |
| Make the installer for this computer | `npm run installer` |
| Make the two Microsoft Store packages | `npm run store` |
| Test the packed app on throw-away data | `node scripts/check.mjs "release\win-arm64-unpacked\Suprasuta Questionnaire.exe"` |

Results are in `release/`. The version comes from the project's `package.json`: `20261229.1.7` is `1.7.0` to Windows, which only accepts small numbers. Raise main or minor for every release, or Windows and the Store will not see it as newer.

Never packed: `config/signin.local.json`, the learner's data, and `gaze-picture.jpg` (checked by `scripts/build.mjs`). Both are read from the learner's own folder instead.
