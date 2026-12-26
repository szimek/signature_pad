# AGENTS.md

Guidelines for coding agents (implementing features, bug fixes, and refactors)
and PR review / issue triage agents working in `signature_pad`.

## Project Philosophy & Scope

- **Primary goal:** Collecting signature data and calculating signature strokes.
- **Minimal drawing & saving:** Drawing and saving (`toDataURL`, `toSVG`,
  `fromDataURL`, canvas rendering) are intentionally minimal because they are
  not the primary goal. Small, lightweight, zero-dependency additions are
  acceptable, but avoid heavy rendering features, new export formats, or image
  post-processing.
- **Building block, not a standalone product:** This library is meant to be
  embedded inside signature collection software, not shipped as a standalone
  signing application.
- **General canvas drawing:** The library can be used for general drawing on a
  canvas, but general drawing is not a goal outside of drawing signatures.
- **Existing borderline features:** Maintain existing capabilities leveraged for
  general drawing patterns (such as `compositeOperation` used in erase demos)
  and fix bugs so existing users are not broken, without expanding them into
  dedicated drawing or eraser tools.

### In Scope

- Bug fixes across input handling, stroke math, and existing APIs.
- Mouse, touch, pointer, and pen input reliability.
- Bézier and velocity stroke interpolation math.
- Core signature data fidelity.
- Richer signature/stylus capture data (e.g., pressure, tilt, azimuth,
  velocity/pressure tuning) as long as the API stays minimal and
  zero-dependency.

### Out of Scope

Features that can be implemented outside this repo using existing APIs
(`toData()`/`fromData()`, the `<canvas>` element, events, CSS, or external
post-processing) do not belong in the core library:

- Image post-processing (cropping/trimming, resizing, watermarks, PDF or file
  download helpers).
- App-level state and UI (undo/redo history, toolbars, canvas resize/DPI
  handling, framework wrappers).
- General drawing tools (shapes, text, dedicated eraser modes,
  brushes/textures, layers, zoom/pan).
- Server-side or storage helpers (uploading, encoding/decoding, persistence).

## Scope Enforcement & Triage

- **Coding agents:** Push back first when asked to add an out-of-scope feature.
  Explain why it does not belong in the core library and how to implement it
  externally. Proceed only if explicitly overridden.
- **PR review & issue triage agents:**
  - Apply the *"Can this live outside `signature_pad`?"* litmus test.
  - Redirect or reject additions achievable via existing APIs with a suggested
    external approach (or a `docs/` / `README.md` pattern).
  - Flag any PR introducing new public APIs or options for extra maintainer
    scrutiny.

## Codebase Layout

- `src/signature_pad.ts`: Main `SignaturePad` class (input handling, stroke
  calculation, canvas rendering, `toData`, `fromData`, `toDataURL`, `toSVG`,
  `fromDataURL`).
- `src/point.ts`: `BasicPoint` interface and `Point` class.
- `src/bezier.ts`: Cubic Bézier curve interpolation and length approximation.
- `src/signature_event_target.ts`: `EventTarget` wrapper with legacy fallback.
- `src/throttle.ts`: Event throttling utility.
- `docs/`: Interactive demo (`docs/index.html`, `docs/js/app.js`,
  `docs/css/signature-pad.css`) and built UMD bundle
  (`docs/js/signature_pad.umd.min.*`).
- `tests/`: Node unit tests with SVG snapshots (`tests/snapshots/*.svg`) and
  Playwright Chromium tests (`tests/playwright/`,
  `tests/playwright/snapshots/*.png`).

## API, Compatibility & Runtime Invariants

- **Zero runtime dependencies:** Do not add runtime `dependencies` to
  `package.json`.
- **Backwards compatibility:** Avoid breaking changes to public APIs, options,
  events, or the serialized `PointGroup` / `BasicPoint` format (`toData()` /
  `fromData()`). New fields must be optional and backwards-compatible unless a
  major release is explicitly requested.
- **TypeScript & build:** `tsconfig.json` uses `strict: true`,
  `lib: ["DOM", "ES2015"]`, and explicit `.ts` import extensions
  (`allowImportingTsExtensions: true`). Bundles are built via `esbuild.config.js`
  (ESM + UMD) with `.d.ts` declarations emitted via `tsc`.

### Browser & Runtime Invariants

- iOS/iPadOS Scribble workaround: uses mouse + touch events instead of
  `PointerEvent` on iOS (`SignaturePad#on`).
- iOS ≤ 13 `EventTarget` fallback to `document` in
  `src/signature_event_target.ts`.
- Safari `webkitUserSelect` handling alongside `userSelect` and `touchAction`.
- Cross-window / pop-out window event binding via
  `canvas.ownerDocument.defaultView` (`_getListenerFunctions`).
- `devicePixelRatio` clamped to `>= 1` (`Math.max(window.devicePixelRatio || 1, 1)`).

## Demo (`docs/`) & Documentation (`README.md`)

- Treat `docs/` as a showcase for external patterns built on `signature_pad`
  (undo/redo, save/download, canvas resize/DPI handling, pop-out window). Small
  demo updates are welcome alongside library changes.
- Keep `README.md` in sync whenever public APIs, options, events, or
  external-pattern demos change.

## Development, Testing & Release Workflow

Package manager: Yarn 4 (`yarn@4.18.1`).

### Commands

- `yarn test` — Node test runner with jsdom and SVG snapshots
  (`yarn test:update` to update SVG snapshots).
- `yarn test:playwright` — Builds bundles and runs Chromium screenshot/pixel
  tests (`yarn test:playwright:update` to update PNG snapshots).
- `yarn lint` — ESLint on `{src,tests}/**/*.ts`.
- `yarn format` — Prettier on `{src,tests}/**/*.{js,ts}`.
- `yarn build` — Lint, clean `dist/`, build ESM/UMD bundles, emit `.d.ts`
  types, and copy the minified UMD bundle to `docs/js/`.

### Testing & Snapshots

- Add or update unit tests for bug fixes and behavior changes.
- Add or update Playwright tests for rendering or pointer/mouse/touch
  interaction changes.
- Never update SVG (`tests/snapshots/*.svg`) or PNG
  (`tests/playwright/snapshots/*.png`) snapshots without inspecting the diff and
  explaining why output changed. Playwright baselines are Linux
  (`ubuntu-latest`) snapshots without platform/browser suffixes
  (`playwright.config.ts`).

### Commits & Releases

- Use Conventional Commits (`fix:`, `feat:`, `chore:`, `test:`, `docs:`,
  `refactor:`; use `!` / `BREAKING CHANGE:` only when explicitly requested)
  because `semantic-release` publishes from `master` and `beta`.
- Do not manually edit `package.json`'s `version` or `CHANGELOG.md` (managed
  by `semantic-release`).
