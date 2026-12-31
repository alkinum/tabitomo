# Travel and translation tests

Playwright starts a preview server for the current production bundle. Build before running the browser suite. Install browser dependencies once with `pnpm test:install`.

```sh
pnpm build
pnpm test:e2e
```

Use `pnpm test:e2e:ui` for the interactive runner or `pnpm test:e2e:headed` for a visible browser. To isolate an interaction, run a single spec and project.

```sh
TABITOMO_E2E_PORT=4285 TABITOMO_REVIEW_DIR=/tmp/tabitomo-review \
  pnpm exec playwright test e2e/travel.spec.ts --project=chromium
```

## What each flow covers

| Specs | Checks |
| --- | --- |
| [Landing](landing.spec.ts) | First visit, return visits, read-only city preview and adding a sample trip |
| [Travel](travel.spec.ts) | Hand-built days, connections, keyboard menu focus, long notes and menu dismissal on scroll, saved reading positions and unsent drafts, suggestions, offline phrases, journal persistence, updating an open app across tabs and recovery from a retired entry script |
| [Travel maps](travel-maps.spec.ts) | Keyless map loading and recovery, zoom and pin persistence, transport comparisons, manual time priority and verified Guide suggestions through the Geoapify handler |
| [Layout](main-layout.spec.ts) and [safe areas](safe-area.spec.ts) | Desktop and phone controls, settings tabs, insets and reduced visual viewport while typing |
| [Interaction and accessibility](ui-review.spec.ts) | System contrast changes, forced colors, selected sources, switches, keyboard focus and modal dismissal |
| [Model selection](translation-models.spec.ts) and [setup](setup-layout.spec.ts) | Dedicated translator, active service shortcut, custom model entry and form sizing |
| [Recovery](workspace-recovery.spec.ts) and [privacy](privacy.spec.ts) | Canceled work, storage errors, retries, credentials and data controls |
| [Voice](travel-voice.spec.ts), [QR](settings-qr.spec.ts) and [camera](settings-camera.spec.ts) | Recorded utterance order, microphone cleanup, full-frame QR decoding, a second scan after a wrong password and synthetic camera preview |

The hardware camera fixture uses Chromium. All five projects exercise QR imports with a canvas stream, delayed camera permission and a stalled first frame. On headless Linux, Firefox needs a working audio output clock even for generated microphone samples. The [CI workflow](../.github/workflows/e2e-tests.yml) creates a PulseAudio null sink on its disposable runner.

Offline navigation and recovery from incorrect HTML responses for runtime assets also run in Firefox and WebKit. To check the production speech and OCR workers against real models, see [local media tests](../docs/travel-assistant.md#verification). The keyboard tests simulate viewport geometry. Use an iOS Release build for native keyboards, sheets and UIKit controls. The [verification guide](../docs/travel-assistant.md#verification) also covers Expo, XCUITest and MapKit.

Run `pnpm test:web:geo` for the API contract, `pnpm test:web:geo:pages` for the compiled Cloudflare Worker and `pnpm test:web:mapkit` for the alternative Apple adapter. Provider requests use fixtures unless an explicitly separate integration check is running. No deployment is needed.
