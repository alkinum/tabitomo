# tabitomo · Travel companion

A trip connects a day planner, a local guide, a phrasebook and a translator. A person can plan an entire trip without signing in, setting up AI or granting location access.

[Web itinerary](travel/web-plan.png) · [Day map](travel/web-map.png) · [Pin picker](travel/web-pin.png) · [iOS walking route](travel/ios-route.png) · [Travel options](travel/ios-options.png) · [Increased contrast](travel/ios-edit-stop-dark.png) · [Offline reordering](travel/ios-nearby.png) · [iPhone and iPad screens](app-store/screenshots.zh-CN.md) · [Artwork](travel-artwork.md)

## Responsibilities

| Component | Behavior |
| --- | --- |
| [Shared travel core](../packages/tabitomo-core/src/travel) | Calendar arithmetic, validation, stop ordering, connection times, provider requests, source filtering, model output parsing, cancellation and journal transitions. |
| [Web](../src/travel) | Plan at `/app`, Guide at `/app/guide`, Phrases at `/app/phrases`, Translate at `/app/translate`. A separate `/welcome` introduces the product. Editing uses accessible dialogs. The translator retains its draft between tabs and cancels in-flight requests when hidden. |
| [Expo](../apps/mobile/src/travel) | Phone and tablet tabs, native sheets, system date and time pickers on iOS, speech playback and the existing translation, camera and voice workspace. Expo Web exercises React Native fallbacks for the system controls. |
| [Apple adapters](../apps/mobile/modules/tabitomo-travel/ios) | Native MKMapView, MKLocalSearch, MKDirections, forward and reverse place lookup, foreground Core Location, protected file storage and system text generation. |
| [Inference](../packages/tabitomo-core/src/settings.ts) | Remote providers, separate local profiles and device text inference. Translation, ASR, OCR, vision and search can use independent providers. |

## Navigation and editing

- **Plan**, **Guide**, **Phrases** and **Translate** stay in a fixed order. A tab switch keeps the reading position and unfinished questions in memory. Reselecting a travel tab returns to its top. Opening Guide or Phrases from a stop starts at that stop. A different day or trip resets its context. See [Apple’s tab bar guidance](https://developer.apple.com/design/human-interface-guidelines/tab-bars).
- Tap the destination to switch trips and the date to edit trip details. Tap a stop to edit it. The list previews up to two address lines and three lines of notes. The editor retains the full text. Its **…** menu includes **Directions**, **Ask guide**, **Phrases**, **Edit stop** and the available moves. The row between visits opens transport options. On a wide iPad the tabs move to the top. The timeline sits beside the route, the guide and practice controls sit beside their results, and the translator pairs source and output. Narrow windows and accessibility text sizes use a single column.
- [Native controls](../apps/mobile/modules/tabitomo-layout/ios/TravelControls.swift) use UIKit tabs, menus, buttons and segmented controls. System materials are reserved for navigation and actions. Travel forms keep a single confirmation at the top of the [sheet](https://developer.apple.com/design/human-interface-guidelines/sheets). In iOS settings, tap the title to switch sections. Web has a sidebar at desktop widths and a keyboard-accessible tab list on phones.
- Both surfaces respond to system contrast and appearance changes. The Web keeps selection and keyboard focus distinct in forced colors. The iOS app uses system controls and stronger separators when Increase Contrast is on. See [Apple’s accessibility guidance](https://developer.apple.com/design/human-interface-guidelines/accessibility).
- Model setup is optional. The translator toolbar targets the connection for the current task. Generated suggestions are labeled and can be reviewed before applying them. The landing page previews an editable day without creating a trip until **Add to trips** is selected. See [Apple’s guidance for generative AI](https://developer.apple.com/design/human-interface-guidelines/generative-ai).

## A day in the planner

- Dates and appointment times are local to the destination. A trip can span 1–60 calendar days, each with up to 16 stops. Add a place by name, address, coordinates, search or a map pin. Edit the stay, appointment, activity, travel time or notes. Move stops within a day or across days. Shortening a trip requires emptying days that would be lost.
- Each connection uses the destination stop's mode override or the day's default. A manual duration takes priority over a live estimate. Changing an endpoint or mode clears affected times, while explicitly re-entered times are kept. **Add after** chooses a position when adding a stop. A confirmed detour defaults to the two stops used in the estimate. The timeline flags gaps and late arrivals. If a duration is missing, the displayed end is the earliest possible end.
- **Group nearby stops** is local. With three or more pins, 2-opt tries shorter paths between fixed reservations while preserving the first stop. Preview total straight-line distance, changed connections and schedule conflicts. **Keep current order** discards the proposal.
- **Plan with AI → My stops** accepts only a complete permutation with all fixed positions preserved. Pin distances are rounded to 0.1 km. Long days include the three nearest neighbors of each stop. **New stops** previews suggested places, visit lengths and transport modes. Only checked places are added. Model coordinates, booking times and travel-time claims cannot become schedule data. Confirm a result with **Find pin** or edit it manually.
- **… → Directions** on a stop compares the journey from a one-time fix without modifying the itinerary. Selecting an existing connection instead compares departures from its previous stop. A comparison highlights the quickest option only among multiple successful estimates with a distinct minimum in whole minutes. The planned arrival uses the day's previous departure and the live duration. An incomplete preceding route gives an earliest arrival. Manual durations stay in place until the user chooses a replacement.

### Following the day

In the [Kyoto example on Web](travel/web-progress.png), a traveler has visited Kiyomizu-dera. Their next planned stop is Yasaka Shrine, but they are already 20 m from Nishiki Market. They can navigate there, make it the next stop, or keep the original order. The example uses a simulated location and clock with live OpenFreeMap tiles.

- The day list is the saved plan. A visit is an explicit local date and time, with no recorded device coordinates. Tap a circle to [mark or undo a visit](travel/ios-progress-dark.png). Skipped stops stay in their original slots for **Restore**. Route indices, map pins and automatic ordering use the active stops. A skipped connection suspends its manual time. Entering a new bypass time ties it to the actual origin. Restoring the original route never applies a bypass estimate to the wrong pair.
- **Make next stop** moves a remaining stop to the first pending slot. **Move after** also supports the start of the day and a different day. Only a deliberate manual edit can move a visited stop. Guide requests can include the visited flag. They exclude actual visit and departure times.
- **Adjust times** starts at the last consecutively visited stop, even if the original day has ended. Pick the scheduled date or the next calendar date. **Now** reads the current time and date together, even across midnight. Review the proposed departure, remaining arrival times, missing journeys and [reservation conflicts](travel/ios-adjust.png) before applying it. Restore the planned departure to remove that adjustment. Fixed times and recorded visits are unchanged. The route summary counts travel time and missing connections after the last confirmed departure.
- Time reminders use the device’s local date and clock. The date strip rechecks the local date each minute, including after a clock change. Check that the device clock matches the destination. The current day can continue after midnight for an overnight itinerary. A booking due soon takes priority. The app keeps the selected date and offers **Today** on another day of the same trip.
- **Use location** starts a foreground check about every 25 seconds. A fix older than a minute or less accurate than 150 m cannot trigger nearby advice. Distance plus the reported uncertainty must fit within 400 m for a nearby stop or 120 m for **Almost there**. Direct distances do not predict travel time. The user decides whether to change the order or mark a visit.
- With map services, **Check ETA** asks for the selected mode from the latest position. A time-of-day search suggests a nearby bakery, restaurant, café, sight or convenience store when the plan allows. Results are limited to 750 m, omit known stops and require review before insertion. In an [iPhone simulator search in Beijing](travel/ios-nearby-shop.png), MapKit returned a convenience store 60 m in a straight line from a simulated public location. Results do not establish opening hours. Estimates and suggestions expire with time and movement. Neither tool contacts a language model.
- The monitor drops fixes and cancels pending requests when a sheet covers Plan or the app is hidden. Leaving Plan or changing days ends the session. No background permissions or location history are used. On Web the [browser location watch](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition) is released after each reading. iOS requests a fresh [Core Location fix](https://developer.apple.com/documentation/corelocation/configuring-your-app-to-use-location-services).
- **Navigate** passes the stop and mode to [Apple Maps](https://developer.apple.com/documentation/mapkit/unified-map-urls). Maps supplies the origin. For a pin and a non-transit mode the link requests a three-second start delay on supported clients. Text matches and transit open a route for review. The overview shows visited pins with a check. Mid-trip directions include only pending waypoints.

## Travel history and footprints

Open **Travel history** from the clock in Plan or the trip list. [Trips](travel/ios-history.png) includes completed journeys, past plans and trips with visits. Select **Record trip** to add an earlier journey, dates and a note. The year and month filters include any matching day, including a visit recorded outside the scheduled date range. A trip across New Year can be found in either month. Selecting it opens the matching day.

The [iOS](travel/ios-footprints.png) and [Web](travel/web-footprints.png) Footprints lists show confirmed visits and independent entries by the date of the visit. A planned place never counts as a visit just because its date passed. Use **… → Log visit** to backdate a stop or add a note. Changing a stop’s day, name or pin keeps its visit. Deleting the visit leaves the stop in the plan. Deleting its stop or trip also removes that linked visit.

For an unplanned place, choose [Add footprint](travel/ios-footprint-dark.png). A name and date are enough. Time, area, note and pin are optional. Use the map, enter coordinates or request one location fix. A fix only fills the draft. Saving the entry records that pin. The app does not collect a track. **Show map** plots the displayed entries with usable pins. Tap a [marker](travel/ios-footprints-map.png) to open its entry. **Show more** expands the list and map together.

On iOS, tap the [cloud in Travel history](travel/ios-travel-sync.png) or open **Settings → Data → iCloud for travel**. Turn on **Sync trips and footprints** on devices using the same iCloud account. Changes merge on local edits, app launch, return to the foreground and **Sync travel now**. While the app stays active it also checks for changes every two minutes. Web keeps a browser-local journal. Saved dialogues remain local on both platforms. See the [CloudKit contract](../schemas/cloudkit/README.md) for merge, deletion and account rules.

## Map behavior

| Function | Web default | Web with Geoapify | iOS and optional Web MapKit |
| --- | --- | --- | --- |
| Display a day and pick a pin | MapLibre GL JS with [OpenFreeMap](https://openfreemap.org/quick_start/) | Same renderer | Native MapKit or MapKit JS |
| Find pins and nearby places | Manual coordinates, map picker or Apple Maps handoff | Forward and reverse geocoding, nearby Places | Apple search and reverse lookup |
| Plan a connection | Type a duration or open Maps | [Geoapify routing](https://apidocs.geoapify.com/docs/routing/) for walking, driving, cycling and transit | Walking, driving and cycling where supported |
| Public transport | Apple Maps links | Transit estimates, with an explicitly labeled approximate fallback where needed | iOS transit ETA. Web MapKit opens Apple Maps |
| Nearby questions | Visible location and selected day | [MCP place lookup](https://apidocs.geoapify.com/docs/mcp/search-places/) and [walking matrices](https://apidocs.geoapify.com/docs/mcp/calculate-route-matrix/) | Apple search and a bounded set of walking directions |

### Enable services

- **Static Web** needs no key. Use **Route & maps → Show map** on a day with pins, or **Add stop → Pick on map**. The renderer loads when opened. Map tiles need a network connection and a WebGL 2 browser. Attribution stays visible. Offline editing, manual transfers and the local route-order preview still work. The app does not use public Nominatim autocomplete, public routing demo servers or bulk tile downloads.
- **Local development** uses the optional `GEOAPIFY_API_KEY` in the server environment or the ignored `.env.local` at the repository root. Restart `pnpm dev` or `pnpm preview` after setting it. Keep the key out of `VITE_*`, settings, shared links and mobile builds.
- **Cloudflare Pages** can bind the same secret at runtime to [the Pages Function](../functions/api/geo.ts). Copying only `dist/` gives a static site. The server reads the key for a fixed set of [REST and MCP operations](../server/geoapify.ts). GET `/api/geo` reports availability without user data. POST accepts bounded same-origin JSON requests, discards upstream error bodies and returns only normalized results with `Cache-Control: no-store`. A host should apply a request budget to this public endpoint and monitor [provider credits](https://www.geoapify.com/pricing/). Origin checks do not authenticate a caller. No deployment is required for local testing.
- **MapKit JS** remains available when `VITE_MAPKIT_TOKEN` contains a domain-restricted public token. Set `VITE_MAP_PROVIDER=maplibre` to explicitly select the default renderer in a build that also has this token. Apple signing keys stay off the client. The Apple adapter uses only its own services. Stops marked as Apple results remain editable in a local journal after changing providers, but are excluded from third-party map overlays and routing. Existing journal records without a source remain readable.

### What is estimated

A map without a known center starts at world scale. Tap to zoom into a neighborhood, then choose the pin location. A failed basemap offers a retry and leaves manual editing available. Only service geometry is drawn. Missing segments remain gaps. Times are estimates, with no promise of live traffic, parking, a particular departure or guaranteed transfers. A manually supplied duration takes priority in the schedule. Use [Apple Maps links](https://developer.apple.com/documentation/mapkit/unified-map-urls) for navigation and departure details. Mixed routes open one leg at a time. Directions from here omit the origin so Maps can use its own location permission.

**Guide** gives visible search results priority. A local category match on a nearby question can look up cafés, restaurants, museums, parks, hotels, pharmacies, supermarkets, attractions, transit stations, convenience stores, bakeries and ATMs in the selected area. When a specific origin is known, walking estimates use that point. If the next stop has a pin, extra time is the walk via the candidate minus the direct walk to that stop. Two directional Geoapify matrices cover at most five candidates. Apple devices and MapKit JS compare up to three places. The app controls these calls so local models can use their results without tool-calling support. An unlocated candidate never receives a made-up arrival time. **Show on map** opens the verified places in the current map. Adding one still requires a separate save.

A “10-minute walk” and “5 extra minutes on the way to the next stop” are different constraints. The [walking rules](../packages/tabitomo-core/src/travel/walking.ts) recognize common explicit minute limits in English, Chinese, Japanese and Korean. They filter candidates before model inference using rounded-up walking times. A place with an unknown duration cannot pass a limit for that duration. If no route qualifies, Guide keeps the question editable and explains what is missing before sending it to a model or web search. Select a pinned starting stop and pin the next stop for a detour. The extra time excludes the visit itself. Other phrasings and units may require manual comparison.

## Guide, language and data

Guide and Phrases use the visible trip, selected stop, typed area or a one-time device location. Search for nearby places before asking a question to give the model real map candidates. Exact, unambiguous names can carry verified pins back to the planner. Users can choose the spoken language and the language used for explanations separately. Scene-specific dialogues support playback, copy and local saving. Starter conversations work offline in English, Japanese, French and Chinese. Without a trip, practice starts in Japanese, or in English when the interface is in Japanese.

A question typed in Translate’s Q&A can be copied into Guide with **Open in Guide**. Review the selected area and question there before submitting a location-aware request. The shortcut leaves the original text in Translate and preserves an existing Guide draft. Quick answers in Translate still use its normal automatic request behavior.

The `inference` group preserves the previous provider profile and adds `mode`, a local connection and a separate search key. The local profile accepts loopback and LAN endpoints. Device inference uses [Apple Foundation Models](https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel) or the [browser Prompt API](https://developer.chrome.com/docs/ai/prompt-api) when supported. A failed device or local call never triggers a remote fallback. A local server may have its own upstreams. Inspect the separate task overrides before assuming a session is offline.

The model split follows Patter's use of general chat, translation and recognition models. A compatible endpoint can serve [Hy-MT3](https://huggingface.co/tencent/Hy-MT3-1.8B) or [TranslateGemma](https://huggingface.co/google/translategemma-4b-it) separately from the guide. Qwen3-ASR needs a compatible transcription server. See [model configuration](../.agents/translation-models.zh-CN.md) and [mobile recognition packs](../.agents/mobile-model-assets.md).

For realtime speech on Web, a [Web Audio worklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process) separates utterances from a mono microphone stream. Each submitted segment is downsampled to 16 kHz and packaged as a standalone PCM16 WAV. The queue preserves spoken order. Stop flushes the last utterance. Leaving Translate cancels pending uploads and discards unsubmitted samples. If realtime mode is off, the browser uploads its complete recording using the actual container type. iOS uses native capture, Apple Speech or the chosen recognition service. See [synthetic microphone tests](../e2e/travel-voice.spec.ts).

The Web recognizer runs a bundled version of `speech-asr` in a worker. Configure a directory of model data accessible from the browser. Both packs require `tokens.txt`. Whisper needs `encoder.onnx` and `decoder.onnx`. SenseVoice needs `model.onnx`. Both listen for the source language unless Settings fixes another one. SenseVoice knows Chinese, Cantonese, English, Japanese and Korean only. For realtime local speech, `silero_vad.onnx` is optional. The app uses energy detection when that file is missing. Old `localAssetBaseUrl` values are ignored. Only eligible, complete model responses can be cached for offline use. A browser can evict cached files. The service worker rejects HTML fallback pages and responses marked `no-store` when it reads and writes lazy map, dictionary and recognition assets.

- Using an online feature sends the corresponding request without an extra tabitomo confirmation. System permissions are requested on use. [Privacy text](../packages/tabitomo-core/src/legal.ts) and [release review](app-store/privacy-answers.zh-CN.md) cover recipients and settings recovery.
- OpenFreeMap receives requests for visible tiles. Geoapify receives relevant geographic inputs through the host for enabled operations. Apple receives requested places, regions and origins for Apple Maps. A device fix never becomes a journal entry. Guide coordinates are rounded to two decimal places. Stop notes, address fields, IDs and raw pins are omitted from prompts. Text supplied by the user may itself be identifying.
- [DeepSeek Web Search](https://api-docs.deepseek.com/guides/search/) is optional, including with a local model. The dedicated key takes priority. Only an exact direct DeepSeek endpoint can reuse a provider key. The standalone text search requests up to five results using the question, visible area, date and relevant scene or stop names. Retrieved excerpts are untrusted data. HTTPS result links come from returned sources. Empty results, errors and cancelled requests have distinct handling.
- The journal stores trips, confirmed visits, standalone footprints and saved dialogues separately from configuration. Web uses `tabitomo.journeys.v1` in local storage. A separate IndexedDB counter records only a revision number for concurrent updates. Browsers without IndexedDB use a saved-snapshot check. Other tabs pick up deletions, block stale saves and cancel requests on model changes. Native iOS writes an atomic, file-protected journal excluded from backup. Local settings use Keychain on iOS and browser storage on the Web. iOS opens and saves locally while iCloud sync runs in the foreground. An offline first setup leaves untouched groups available for the account’s settings on reconnect. Encrypted settings transfers and private CloudKit settings sync include provider preferences, never the journal, location, chat history, routes or downloaded files. Travel and settings each have independent local and cloud deletion controls. Local model removal is separate.
- File, QR and cloud imports validate the settings and supported schema version before applying them. Use an encrypted `.ttconfig` file when the payload exceeds the QR limit. The Web camera reader decodes the full video frame locally. Opening the import sheet and decoding a code do not apply settings.

## Interface languages

[The i18n module](../packages/tabitomo-core/src/i18n/index.ts) serves both apps. English source text is the message key and the fallback. Each [catalog](../packages/tabitomo-core/src/i18n/messages) is loaded when its language is first used. The Web app precaches the catalogs for offline use.

- Wrap text shown to people in `t('…')`, and counts in `plural(n, one, other)`. Mark constants with `msg('…')` and translate them where they are displayed. Keep a sentence in one message with `{placeholders}`. Do not join fragments, since word order differs between languages.
- Model prompts stay in English and name the reply language. Never pass them through `t()`.
- Place categories and starter questions trigger map lookups by matching words. A new translation has to match the patterns in [`nearby.ts`](../packages/tabitomo-core/src/travel/nearby.ts). [Catalog tests](../packages/tabitomo-core/src/catalogs.test.ts) check this for each language.
- `languageInText()` gives a language name in the form used inside a sentence. `languageName()` is for lists and labels.
- The choice is stored per device: `localStorage` on Web and `Settings` on iOS. It is not part of settings sync or configuration exports.
- iOS permission prompts are separate. Edit both `apps/mobile/locales` and the matching `InfoPlist.strings` in `apps/mobile/ios/tabitomo/Supporting`.

After changing text, run `pnpm test:i18n`. It reports missing, unused and mismatched messages in every catalog. To add a language, extend `UI_LANGUAGES` and `LOCALE_TAGS`, add a catalog, then register it in `src/locale.ts` and `apps/mobile/src/locale.ts`, in the iOS permission texts, and in the Web and mobile language reviews.

## Verification

Use the pnpm version pinned in the workspace. The Web suite requires an up-to-date production build. The two live scenes request Apple services using a disposable simulator with a simulated public location. Set `IOS_SMOKE_OS_VERSION` to an exact installed version and `IOS_SMOKE_DEVICE_TYPE` to a simulator device identifier to verify a specific combination. Unavailable selections fail explicitly. Native checks open the app in English. Set `IOS_SMOKE_LANGUAGE` to `zh-Hans`, `zh-Hant`, `ja`, `ko`, `fr` or `es` to capture the scenes in another language. The configuration and QR scenes need English, because they recognize the Keychain error of an unsigned build by its text.

```sh
pnpm test:core
pnpm test:i18n
pnpm --dir packages/tabitomo-core exec tsc --noEmit
pnpm typecheck
pnpm --dir apps/mobile typecheck
pnpm lint
pnpm test:mobile:parity-audit
pnpm test:mobile:web-smoke
pnpm test:mobile:model-assets --offline
pnpm test:mobile:icon-parity
pnpm build
pnpm check:pages-assets
pnpm exec playwright install
pnpm test:e2e
pnpm test:web:mapkit
pnpm test:web:geo
pnpm test:web:geo:pages
IOS_SMOKE_ALL_THEMES=1 pnpm test:mobile:ios-smoke
IOS_SMOKE_INCREASE_CONTRAST=1 IOS_SMOKE_ALL_THEMES=1 IOS_SMOKE_SCENES=travel-plan,travel-stop,settings-image pnpm test:mobile:ios-smoke
IOS_SMOKE_SCENES=travel-live,travel-live-options pnpm test:mobile:ios-smoke
```

To exercise the production ASR and OCR workers with actual models, run `pnpm test:web:local-media`. It downloads and checks the model files, then repeats recognition with Chromium offline. The translation step uses a fixture. By default the test synthesizes an airport ticket request with `say` and `afconvert` on macOS. Elsewhere set `TABITOMO_AIRPORT_SAMPLE` to a mono 16 kHz PCM16 WAV of “I need a ticket to the airport please.”

### Testing native interactions

The optional [navigation test](../scripts/ios-navigation/Tests/Navigation.swift) exercises the installed app with XCUITest. It uses XcodeGen for an isolated runner. It checks nearby recommendations, arrival and departure changes, skipping and restoring a stop, the Q&A handoff, native settings, stop editing, scroll position and persistence after relaunch. The command creates and deletes a fresh iPhone 16 simulator and does not change the Expo Xcode project. Keep the Release build between the two commands.

```sh
export IOS_SMOKE_DERIVED_DATA_PATH="$(mktemp -d)"
IOS_SMOKE_SCENES=travel-home,travel-plan,travel-progress,travel-adjust,travel-stop,settings pnpm test:mobile:ios-smoke
pnpm test:mobile:ios-navigation
# Exercise both responses to the system location prompt on a fresh simulator
IOS_NAVIGATION_LOCATION_PROMPT=1 pnpm test:mobile:ios-navigation
IOS_NAVIGATION_HISTORY=1 pnpm test:mobile:ios-navigation
# Optional live Apple Maps search and relaunch check using a new simulator
IOS_NAVIGATION_LIVE_MAPS=1 pnpm test:mobile:ios-navigation
```

### 2027-01-01 interface language checks

- The [language suite](../e2e/language.spec.ts) opens the Web app in each translation at 390 and 320 px in all five browser projects. It covers every tab, all settings sections, a sample trip and the stop editor, and looks for overflow and words split across lines. The [Expo review](../scripts/language-mobile-review.mjs) does the same for the tabs and Settings on phone sizes.
- On an iOS 27.2 iPhone simulator, the Release app followed French, Spanish, Japanese and Traditional Chinese device languages. The remaining native scenes and the navigation, history and location tests ran in English.
- The translations are machine-written and checked for completeness, placeholders and place lookups. Native speakers have not reviewed them.

### 2027-01-01 travel history checks

- The [browser suite](../e2e/travel-history.spec.ts) passed in all five projects. The [native iPhone test](../scripts/ios-navigation/Tests/History.swift) logged visits and a standalone pin using a simulated location, kept its date filters through the sync sheet, and verified local persistence and deletion after relaunch. Small-screen Dynamic Type and the iPad layout were checked separately.
- The [sync suite](../packages/tabitomo-core/src/travel-sync.test.ts) uses simulated CloudKit responses, including simultaneous writes, account changes, quota and device failures, temporary disconnection and deletion while another device is offline. A development-signed iPhone build passed local signature and entitlement checks. A fresh export verified Development. Production deployment and [two-device acceptance](../.agents/ios-real-device-qa.md) are still pending.

### 2026-12-31 local checks

- The Web flow exercises manual edits at 320, 390 and desktop widths, cached offline restarts in Chromium, Firefox and WebKit, local and remote provider boundaries, reviewed AI results, deletion and permissions. Live OpenFreeMap tiles, attribution, editing and reloading a moved pin were verified in desktop Chromium, 390 px WebKit and 320 px Chromium. The Geoapify tests use simulated responses and real request handlers in Vite and a locally compiled Pages Worker. The MapKit JS integration test loads the real loader against a simulated Maps SDK. Expo Web checks interactions at 390 × 844 and 320 × 720.
- The installed Web app prompts before updating. The tab where the user chooses Reload waits for the new service worker to take control. Other tabs retain their drafts. If a previous build requests a retired entry script, an empty document retries once and then offers a manual reload. In local upgrades from the translator build at `4cc69eb`, the previous client sometimes displayed its update prompt twice. Saved settings survived those upgrades.
- iPhone Release simulator checks covered grouped controls, keyboard placement, dark mode, larger text and increased contrast. The 13-inch iPad simulator showed the split layout for planning, phrases and translation. The [stop editor](travel/ios-edit-stop-dark.png) shows the additional field boundaries and adaptive confirmation symbol. Hardware and VoiceOver still need a separate review.
- iOS 27.2 simulator tests used real Apple search, routing and reverse geocoding. Kyoto directions were outside coverage on this connection. A second test using Beijing landmarks returned walking and driving geometry, transit ETA and no usable cycling result. The simulator also verified a protected journal round trip, deletion, location access and directions from a simulated origin. This alternate test itinerary is isolated from the app.
- A fresh iPhone simulator exercised both responses to the system location prompt. After denial the itinerary still supported manual visits and navigation. After a permission reset and approval it showed a nearby market. Another iPhone simulator UI test used a simulated location at a Kyoto market, moved the nearby stop to the front, recorded and undid a visit, adjusted and restored the departure, skipped and restored a stop, then verified a visit after relaunch. Another searched Beijing for cafés, opened a result, added a stop, verified its name and pin after relaunch, received a walking estimate from the simulated position, checked the time-based nearby search and opened the Apple Maps app. A Web test used a local Qwen3 4B model with simulated walk times, a five-minute detour limit, a seven-minute walking limit and a request with no matching route.
- A local Qwen3 4B model on Ollama reordered the Kyoto example using four Chinese and English requests. The test included a completed visit, an adjusted departure, a skipped stop and a fixed booking. All four responses kept the required positions. The request excluded the skipped stop, private notes, addresses and actual visit and departure times. The journal changed only after confirmation. For local classic Qwen3, reordering uses the [short response mode](https://huggingface.co/Qwen/Qwen3-4B) to fit the response budget.
- A local MLX server running Qwen3-4B-Instruct-2507 exercised recommendations, ordering, guide answers and Japanese dialogues. A separate Hy-MT3-1.8B service handled translation. In Chromium a simulated microphone fed two spoken Chinese travel questions through the actual Web recorder. A test-only loopback HTTP adapter passed the audio to Patter's MLX worker with Qwen3-ASR-1.7B. The [recording test captured before the navigation refresh](travel/web-voice.png) preserved both questions in order. This exercised the local models and the compatible request format. No Patter worker, host pairing or inference server ships with tabitomo. No weights are embedded in the Web client. The simulator exercised Whisper Base, SenseVoiceSmall and PP-OCRv6 Small with test inputs. This checks runtime operation and does not establish recognition accuracy.
- A local Qwen3 4B sample turned a ticket to the airport into a plane ticket. Explanations and Q&A now supply a small Japanese vocabulary hint for airport transfers when the input mentions a ground ticket. A repeat through the shared client preserved the distinction in the original examples. The same model still dropped “Kansai” from one airport name and produced awkward wording for a refund. Check names, directions, ticket types and quantities separately when evaluating a model.
- A production browser check recognized a synthetic English utterance with Whisper and SenseVoice, then read an image with PP-OCR on a fresh page offline. The QR round trip verified encrypted settings from light and dark iOS Release screenshots in the browser. Real camera focus and lighting still require device checks.
- On an iPhone SE (3rd generation) with increased contrast and accessibility-large text, the measured root insets matched UIKit, including a zero bottom inset. On the installed iOS 26.2 simulator, Japanese and Chinese sometimes appeared as boxes. An isolated UIKit app reproduced the same issue in UILabel and UITextView, including at standard text size. On the same simulated device type with iOS 27.2 those strings rendered normally. Check physical devices before release.
- Live Geoapify credentials, DeepSeek billing, a signed device with Apple Intelligence, private CloudKit sync, sensor behavior on hardware and production MapKit JS credentials remain outside this verification. The previous site, DNS and R2 download host are retired.

### Sample landmarks

The editable day trips use approximate landmark centers. They do not represent entrances, opening times or verified route durations. See the [sample data](../packages/tabitomo-core/src/travel/samples.ts).

- Kyoto · [Kiyomizu-dera](https://en.wikipedia.org/wiki/Kiyomizu-dera), [Yasaka Shrine](https://en.wikipedia.org/wiki/Yasaka_Shrine), [Nishiki Market](https://www.kyoto-nishiki.or.jp/en/access/)
- Paris · [Louvre](https://en.wikipedia.org/wiki/Louvre), [Tuileries](https://en.wikipedia.org/wiki/Tuileries_Garden), [Musée d’Orsay](https://en.wikipedia.org/wiki/Mus%C3%A9e_d%27Orsay)
- Singapore · [Merlion Park](https://en.wikipedia.org/wiki/Merlion_Park), [Marina Bay Sands](https://en.wikipedia.org/wiki/Marina_Bay_Sands), [Gardens by the Bay](https://en.wikipedia.org/wiki/Gardens_by_the_Bay)
