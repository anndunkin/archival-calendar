# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- Updated build and test tools: `@types/papaparse` 5.5.3, `@types/react` 19.3.4, `ts-jest` 29.4.16, `webpack` 5.114.5, `webpack-cli` 7.3.4 and `webpack-dev-server` 6.5.0. The newer webpack needed one build setting so the PST import worker still loads at runtime.
- Updated build and test tools to new major versions: `@testing-library/jest-dom` 8.0.0, `@types/jest` 30.0.0, `babel-jest` 30.5.2, `jest` 30.5.2, `jest-environment-jsdom` 30.5.2 and `webpack-cli` 8.0.0. No app code changed.
- Jest is back on version 30. It had been held at 29 because of a vulnerable `glob`; that package is now pinned to the patched 15.0.14.
- Removed three dependency pins that are no longer needed.
- TypeScript stays on 6 because `ts-jest` does not accept version 7 yet.

## [1.5.8] - 2027-01-01

### Security
- Updated Electron from 45.8.2 to 45.8.3.
- Patched packages used to build and package the app: `minimatch` 11.0.31, `tar` 8.2.3 and `js-yaml` 4.3.3 and 3.15.3.
- The npm audit reports no known vulnerabilities.
- Updated the pinned setup-node and release-publishing GitHub Actions.

### Validation
- The upgrade test now starts from 1.5.7.

## [1.5.7] - 2026-12-29

### Fixed
- PST and OST imports now bring in meeting notes that Outlook stored only as HTML or RTF, which were previously left blank. To fill in notes for files you imported earlier, import them again with **Merge missing details**.

### Changed
- The import menu and dialog name OST files as well as PST files.

## [1.5.6] - 2026-12-27

### Security
- Updated Electron from 43.x to 45.8.2. Support for Electron 43 is scheduled to end on January 4, 2027.

### Changed
- Updated `better-sqlite3` from 12.x to 13.2.0. It ships one Windows binary that works across Node.js and Electron versions, so builds no longer recompile it for each Electron release. Existing archives open unchanged.
- The Windows upgrade test now checks that a saved archive is unchanged after upgrading from 1.5.5 and after uninstalling.

## [1.5.5] - 2026-12-26

### Changed
- **Ingested Files** is sorted alphabetically by file name (newest first where a name repeats), including the **Check files…** results.

## [1.5.4] - 2026-12-26

### Changed
- **Ingested Files** now opens in its own window, so you can scroll it while the file picker is open. It opens automatically beside the picker when you import a PST, CSV or ICS file, updates after each import, and can also be opened from **File → Ingested Files…**.
- Status is now the second column.

## [1.5.3] - 2026-12-26

### Security
- Cleared all 17 advisories in the build and test tools (`npm audit` reports none). Patched releases of `tar`, `parse5` and `semver` are forced through `package.json` overrides (with `node-gyp` 13, which works with the new `tar`) until the tools that use them update.
- Removed `html-webpack-plugin`, the source of the HTML-parser advisories; a few lines in `webpack.renderer.config.cjs` now write `index.html`.

### Changed
- Building from source needs Node.js 22.22.2 or later.

## [1.5.2] - 2026-12-26

### Added
- A PST file that holds no calendar entries (including none in Deleted Items) is now listed in **File → Ingested Files…** as *no calendar entries*, with a note if part of it could not be read. Choosing it again, or using **Check files…**, says it was already checked. Files that cannot be opened are still listed as *failed*.

### Changed
- The log's date column is headed **Date**.

## [1.5.1] - 2026-12-26

### Fixed
- High memory and processor use: the app reloaded the whole calendar every 1.5 seconds. It now loads once and reloads only after the data changes (import, clear, new or open database, settings).
- A startup error on a brand-new installation while the welcome dialog was open.
- The README gave the wrong folder for `pst-import.log`.

## [1.5.0] - 2026-12-26

### Added
- **Review Deleted Entries**: PST import can check Deleted Items and list only the entries that are not already in your calendar or in the calendars chosen for the import (matched on title and date). Tick the ones to keep; nothing is saved until you choose **Import**. Repeating series, cancellation notices and possibly rescheduled entries start unticked. Saved entries show their source as `<file> (Deleted Items)`.
- **File > Ingested Files**: a log of each imported file with size, date, entries, new, duplicates, entries from Deleted Items and status, plus **Check files…** to see whether a file was already ingested. PST, CSV and ICS files are recognised by content, even if renamed.
- The PST import screen says when a chosen file was already ingested.

### Fixed
- The About box showed version 1.0.0.

## [1.4.0] - 2026-12-26

### Added
- A checklist of the calendars found in the selected PST files, with entry counts and years. Only each file's main **Calendar** is ticked by default (or its only calendar, if there is just one).

### Changed
- PST import no longer brings in every calendar automatically, such as colleagues' shared calendars.

## [1.3.1] - 2026-12-26

### Fixed
- PST import appeared to freeze on calendars with large meetings: the attendee list was reloaded from disk once per attendee. A 279 MB file that had read about 200 items after three minutes now reads all 2,192 in under 10 seconds.

### Added
- A Cancel button while a PST is being read, with live folder and entry counts.
- An entry that stops responding for 60 seconds is skipped and counted as unreadable.
- A `pst-import.log` in the app data folder (file names, folder names and positions; no calendar content).

### Changed
- PST files are read on a background thread, and small disk reads are cached.

## [1.3.0] - 2026-12-25

### Added
- Import calendar entries from Outlook PST and OST files (**File > Import > Outlook PST**), several files at once. Mail, contacts and tasks are not imported, and the PST is never modified.
- Repeating meetings are expanded into individual dates, including moved and cancelled occurrences.
- Time zone and end-year choices for PST imports.
- **Merge missing details** duplicate option for all import types: fills blank fields on the existing entry and never overwrites.
- Automatic database backup before each PST import.

### Changed
- All-day entries recorded with no time or with midnight now count as the same entry when detecting duplicates.
- The Windows installer test now fails if the app shows an error box at startup.

### Fixed
- Worked around a `pst-extractor` 1.12.0 defect that stopped pre-2003 (ANSI) PST files from opening.

## [1.2.7] - 2026-11-30

### Maintenance
- Bumped the release version for a fresh Windows installer; no application behavior or runtime dependency changes.

### Validation
- Hardened the Windows installer repair test to wait for application shutdown before removing the executable.

## [1.2.6] - 2026-11-29

### Security
- Added the Electron Builder `minimatch` 11.0.1 override and aligned the test-only Jest stack to patched 29.7.0-compatible releases.
- Updated the release workflow to Node.js 22 to match Electron and webpack-dev-server runtime requirements.

### Changed
- Updated Papa Parse from 5.7.0 to 5.7.1.
- Set the custom app icon explicitly for the packaged executable and NSIS installer/uninstaller.

### Documentation
- Updated the README current release and Node.js build requirement.

### Validation
- `npm audit` reports zero vulnerabilities; 138 tests pass (6 remain skipped), TypeScript checking and both production builds pass.

## [1.2.5] - 2026-11-02

### Security
- Electron 43.4.0 -> 43.8.6 (patch release on the same major; fixes advisories against 43.4.0).
- Transitive fixes via `npm audit fix` clearing all critical and high findings: handlebars, proxy-addr, shell-quote, body-parser, compression, launch-editor, webpack-dev-middleware, @xmldom/xmldom, brace-expansion, fast-uri, js-yaml, source-map-js, undici, qs.

### Changed
- electron-builder 26.18.1, React / React DOM 19.3.1, Papa Parse 5.7.0, webpack 5.112.2, webpack-cli 7.3.1, webpack-dev-server 6.1.0, Jest / jest-environment-jsdom 30.5.2, ts-jest 29.4.15, css-loader 7.1.5, @testing-library/react 16.3.3, @types/react and @types/react-dom 19.3.0.
- `keyv` 4.5.4 and `cacheable-request` 7.0.4 pins verified intact.

### Notes
- TypeScript stays at 6.0.3: latest is 7.0.2, but ts-jest 29 declares `typescript <7`.
- `@testing-library/jest-dom` stays at 7.0.1 (npm's "latest" tag points to the older 6.9.1).
- Remaining 31 moderate and 1 low audit findings are development-only tooling (Jest and electron-builder's minimatch/glob chain). None ship in the installed app, and npm's only suggested "fixes" are downgrades (Jest 29, ts-jest 27, electron-builder 20).

## [1.2.4] - 2026-08-13

### Fixed

- **Root cause of the blank-window bug found and fixed.** The 1.2.3
  diagnostic build (on-screen error overlay + main-process crash logging)
  caught nothing, because the real failure never throws a catchable JS
  exception in the first place. DevTools console output from a live
  install showed the actual error:
  ```
  Unable to load preload script: D:\a\archival-calendar\archival-calendar\src\main\preload.js
  Error: ENOENT: no such file or directory, open 'D:\a\archival-calendar\archival-calendar\src\main\preload.js'
  ```
  `D:\a\<repo>\<repo>\...` is the GitHub Actions Windows runner's checkout
  path. `src/main/index.ts` computes `__dirname` via
  `fileURLToPath(import.meta.url)` (the standard ESM replacement, since
  `__dirname` doesn't exist natively in ES modules) to build the preload
  script's absolute path. By default, webpack statically replaces
  `import.meta.url` with a hardcoded `file://` URL pointing at the build
  machine's source file location — so every installed copy of the app,
  on every user's machine, was looking for its preload script inside the
  CI runner's now-nonexistent build directory instead of its own install
  directory. Electron logs this preload load failure to the DevTools
  console rather than raising a catchable exception, which is why the
  three prior fix attempts (including 1.2.3's exception/rejection
  handlers) never surfaced anything.
  - `webpack.main.config.cjs`: added `module.parser.javascript.importMeta:
    false` to the main-process config, which disables webpack's built-time
    substitution and leaves `import.meta.url` to resolve at real runtime
    against the file's actual location, matching Node/Electron's native
    ESM behavior.
  - Verified in the rebuilt `dist/main/index.mjs`: zero occurrences of the
    hardcoded CI path remain, `import.meta.url` is preserved as live code,
    and it's used correctly via `createRequire(import.meta.url)`.

## [1.2.3] - 2026-08-13

### Added

- **On-screen diagnostic error reporting.** The 1.2.2 fix (splitting the
  preload build back to CommonJS) was verified correct in the shipped
  binary via asar decompilation, and `node_modules` (including the native
  `better-sqlite3` binary and `electron-store`) were confirmed present in
  the packaged app — but the blank-window symptom was reported unchanged
  after a clean uninstall/reinstall. Since Electron cannot be run headless
  in the environment used to build this app, further static analysis
  cannot pin down the exact runtime failure without a real report from a
  live Windows install. This release adds two safety nets so the *next*
  report contains the actual error instead of a silent blank window:
  - The renderer (`src/renderer/index.tsx`) now catches synchronous mount
    errors, `window.onerror`, and unhandled promise rejections, and paints
    the error message and stack trace directly into the page.
  - The main process (`src/main/index.ts`) now catches `uncaughtException`
    and `unhandledRejection`, shows a native error dialog, and appends the
    error to `<userData>/startup-error.log` in case the process exits
    before any dialog can paint.

## [1.2.2] - 2026-08-13

### Fixed

- **Blank window with a dead menu on every launch, introduced in 1.2.1.**
  The 1.2.1 dependency modernization moved to an ESM main process and, in
  the process, also built the *preload* script as an ES module (`preload.mjs`).
  Electron's sandboxed preload (`sandbox: true`) cannot load an ES module
  preload script, so it silently failed to load, `contextBridge` never ran,
  and `window.archivalCalendar` stayed undefined — the React renderer threw
  on mount and the window rendered blank with an unresponsive native menu.
  The main process entry point (`index.mjs`) legitimately stays ESM; the
  preload script now builds separately as CommonJS (`preload.js`), which
  Electron's sandboxed preload loader supports. Added regression tests
  (`tests/security-electron-hardening.test.ts`) asserting the preload path
  stays `.js` and the webpack preload config never sets `module: true`.

## [1.2.1] - 2026-08-13

### Changed

- **Full dependency modernization.** Updated Electron from 31.4.0 to 43.4.0,
  electron-builder to 26.15.3, React/React DOM to 19.2.8, Jest to 30.4.2, the
  Webpack toolchain, Papa Parse, testing libraries, and their related type
  packages. React 19 type updates replace the removed global `JSX` namespace
  with `React.JSX`.
- **ESM main process.** Updated `electron-store` from 8.2.0 to 11.0.2. Because
  modern electron-store is ESM-only, the app now uses an ESM package boundary,
  emits `.mjs` main/preload bundles, and retains `.cjs` tooling configuration
  files. This follows Electron's ESM guidance:
  https://www.electronjs.org/docs/latest/tutorial/esm
- **Compatible native and TypeScript lines.** `better-sqlite3` is updated to
  12.11.1, the newest safe 12.x release; version 13.x is intentionally avoided
  because it segfaults in the validation sandbox. TypeScript is updated to
  6.0.3, the latest version compatible with `ts-jest` 29.4.12; TypeScript 7 is
  outside that package's declared peer range.

### Security

- Preserved the mandatory `keyv@4.5.4` and `cacheable-request@7.0.4` overrides
  after regenerating the lockfile.

## [1.2.0] - 2026-07-19

### Added

- **Day and Week views.** In addition to Month, Year, Agenda and Annual
  Recurring, the toolbar now offers a **Day** view (a single date's events in a
  vertical detail list) and a **Week** view (a Sun–Sat grid for the week
  containing the anchor date). The existing `‹` / `›` arrows step by **one day**
  in Day view and **seven days** in Week view (with correct month/year rollover),
  and **Today** re-anchors to the current date in whichever view is active. The
  anchor date reuses the existing selected-date state, defaulting to today when
  none is set. Clicking a day in Week view selects it into the side day-panel,
  exactly like Month/Year view. The month/year dropdowns are hidden for Day/Week
  (the anchor date, not a month+year pair, is the navigation unit), consistent
  with Agenda/Annual Recurring. Native menu accelerators were renumbered to keep
  a natural granularity progression: Day `Ctrl+1`, Week `Ctrl+2`, Month `Ctrl+3`,
  Year `Ctrl+4`, Agenda `Ctrl+5`, Annual Recurring `Ctrl+6`.

### Fixed

- **Annual-recurring detection false positives from recurring meetings.** A
  recurring meeting exported as one row per occurrence (weekly team sync,
  recurring 1:1, etc.) could land on the same month+day in two different years
  purely by chance, causing it to be misdetected as an annual event. Detection
  now runs a second pass: for each subject it counts the distinct month/day
  combinations it appears on across the whole archive (fuzzy variants merged when
  fuzzy matching is enabled), and a subject scattered across two or more distinct
  dates is excluded entirely — every cluster for it is dropped. The distinct-date
  count is computed only from non-`RRULE:FREQ=YEARLY` instances, so a genuinely
  yearly RRULE item is still trusted, while a single stray RRULE instance can no
  longer whitewash an otherwise-clearly-recurring meeting. Genuine once-a-year
  items (birthdays, anniversaries) are unaffected — they only ever occur on one
  date, so they pass the new filter trivially.

## [1.1.0] - 2026-07-19

### Added

- **Meeting Organizer / Required Attendees / Optional Attendees fields.** These
  are now first-class event fields (previously users had to squeeze Outlook's
  organizer/attendee columns into the single Description field). They are:
  - stored as dedicated SQLite columns (existing pre-1.1.0 databases are migrated
    in place — the new columns are added and default to empty; no data loss);
  - offered as real targets ("Meeting Organizer", "Required Attendees", "Optional
    Attendees") in the column-mapping dialog, and auto-detected from common CSV
    headers (`Meeting Organizer`/`Organizer`, `Required Attendees`/`Attendees`,
    `Optional Attendees`) and ICS `ORGANIZER`/`ATTENDEE` (REQ/OPT) properties;
  - round-tripped on CSV export (with the same formula-injection sanitization as
    other text fields) and on ICS export (as `ORGANIZER`/`ATTENDEE` lines);
  - shown as labeled rows in the event detail / day panel (only when populated);
  - included in full-text search, alongside subject/description/location/category.

### Fixed

- **Column-mapping dialog overflow with many columns.** Wide source files (e.g. a
  real Outlook export with ~20 headers) previously pushed mapping rows and the
  Cancel/Continue footer off-screen, making the import impossible to complete.
  The modal now caps its height and scrolls its body internally while the title
  and footer stay fixed and always visible. The fix is in the shared `Modal`
  component, so every dialog benefits and short dialogs are unaffected.

## [1.0.1] - 2026-07-19

### Security

- **CSV / formula-injection hardening:** exported CSV fields (subject,
  description, location, category, source) whose text begins with `=`, `+`, `-`,
  `@`, or a leading tab/carriage-return are now prefixed with a single quote so
  opening an exported archive in Excel/Sheets/LibreOffice can no longer execute
  attacker-supplied formulas (e.g. `=cmd|'/c calc'!A1`). Applies to both the
  full-archive and recurring-items CSV exporters.
- **Electron sandbox enabled:** the main `BrowserWindow` now runs with
  `sandbox: true` (in addition to the existing `contextIsolation: true` /
  `nodeIntegration: false`), tightening the renderer's security boundary.
- **Security test suite added** (does not change runtime behavior beyond the
  fixes above):
  - CSV/formula-injection tests asserting leading formula triggers are
    neutralized on export.
  - XSS / HTML-injection component tests asserting malicious event fields render
    as literal text (React escaping; no `dangerouslySetInnerHTML` anywhere).
  - SQL-injection tests confirming all `better-sqlite3` queries are
    parameterized — classic payloads (`'; DROP TABLE events; --`) are stored and
    compared as inert data and never drop or corrupt the table.
  - Malformed / adversarial ICS tests (unterminated blocks, huge property
    values, absurd `RRULE` counts, control characters, deeply repeated blocks)
    confirming the parser fails gracefully and never hangs or crashes.
  - Path-traversal guards asserting main-process file paths derive only from
    native dialogs / `path.join`, never from untrusted string concatenation.
  - An Electron-hardening regression guard locking in the `webPreferences`
    flags above.
  - A local-only (git-ignored) regression test validating the CSV importer
    against a large, real-world Outlook export (BOM handling, multiline quoted
    fields, missing optional columns).

## [1.0.0] - 2026-07-19

Initial release of Archival Calendar — a read-only Windows desktop viewer for
historic calendar data.

### Added

- **Views:** Month, Year, and Agenda views for browsing archived calendar data,
  plus a dedicated Annual Recurring Events tab.
- **Search:** full-text search across event subject, description, location and
  category.
- **CSV import:** automatic column mapping for common Google and Outlook exports,
  a manual field-mapping dialog for arbitrary CSVs, and flexible date/time
  parsing (ISO, US `M/D/Y`, ICS basic, textual months).
- **ICS import:** dependency-free iCalendar parser supporting line unfolding,
  all-day (`VALUE=DATE`) events, `CATEGORIES`, and `RRULE`.
- **Duplicate handling:** on import, detect duplicates by subject + start
  date/time and either skip them or keep both.
- **Annual recurrence detection:** group events on the same month & day across
  two or more years, or carrying `RRULE:FREQ=YEARLY`, with an optional
  fuzzy-subject matching mode and automatic Birthday/Anniversary categorization.
- **Export:** export the full archive to CSV or ICS, and export detected
  recurring items to CSV or to ICS as yearly-recurring events.
- **Portable database:** single SQLite (`better-sqlite3`) file with New / Open /
  Save As support; default at `Documents\ArchivalCalendar\archive.db`.
- **First-run seeding:** bundled sample events loaded once into a new database.
- **Settings:** light/dark theme and fuzzy-recurring toggle, persisted across
  sessions.
- **Application menu** with keyboard shortcuts for views, navigation, find,
  import/export, and database management.
- **Windows packaging:** NSIS installer and portable zip via electron-builder,
  published automatically on `v*` tags through GitHub Actions.

### Known limitations

- **Outlook PST import is not supported in v1.** The import dialog lists it as a
  disabled "coming soon" option; export from Outlook to CSV or ICS in the
  meantime. Native PST support is planned for a future release.
- The app is a read-only archival viewer: creating, editing single items,
  deleting single items, reminders, and recurring-event scheduling are
  intentionally out of scope.
