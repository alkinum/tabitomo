<div align="center">
  <img src="./public/icons/buddy.png" alt="Buddy with a suitcase" width="96" height="96">
  <h1>tabitomo · 旅友</h1>
  <p>Plan a day, find your way and know what to say when you get there.</p>
  <a href="./README.zh-CN.md">简体中文</a>
</div>

![Manual travel times and a reservation in a three-day Kyoto plan](./docs/travel/web-plan.png)

## Take a day trip

Open **Plan** to start a blank trip or try a day in Kyoto, Paris or Singapore. You can plan a day without an account, model or location permission.

1. **Build your itinerary.** Tap the date below the destination to edit trip dates and the local language. Set a start time in **Route & maps**. Add places in any order, choose how long to stay and fix the time of a reservation. Move stops between days or change their order. The timeline shows gaps, missing travel time and late arrivals. Pin every stop to preview a shorter order offline before applying it.
2. **Follow the day.** Tap a circle to mark or undo a visit. **… → Skip stop** leaves a stop off the route until you restore it. Move stops within or across days. In **Adjust times**, choose a departure on the same day or the following day and [preview arrivals and booking conflicts](docs/travel/ios-adjust.png). On today’s plan, tap **Use location** to see [nearby stops](docs/travel/web-progress.png). Choose **Make next stop** to change the order or **Navigate** to open Apple Maps. With map services you can check the ETA or [find a nearby place](docs/travel/ios-nearby-shop.png) for the time of day.
3. **Get around.** Select the connection between two stops to choose walking, driving, transit or cycling. Enter the travel time yourself, open Apple Maps or use **Compare travel times** with a routing service. Open a stop’s **…** menu and choose **Directions** to leave from your current location. On iOS, MapKit can find places, plot the route and compare estimated arrivals against your bookings. Transit estimates exclude line-by-line instructions. Confirm departures in Maps.
4. **Ask a guide.** Pick a stop, type a neighborhood or request a one-time location. With map services, try “Find a café on the way to my next stop with at most 5 extra minutes.” Pin both stops first. You can compare the walk to the café and the time it adds to your route. Optional DeepSeek Web Search shows source links. You can add recommended places individually or preview a new order for your own stops.
5. **Practice a conversation.** Choose **… → Phrases** on a stop. For example, select a market and practice ordering food in Japanese or English. Play a line, copy it or save a conversation for later. Starter conversations in English, Japanese, French and Chinese work without a model.
6. **Translate on the go.** Use text, voice or photos. Switch to language explanations, Japanese reading aids or quick Q&A. Set separate translation, speech, OCR and vision connections when needed.
7. **Remember a trip.** Open [Travel history](docs/travel/ios-history.png) in **Plan**. Choose a year or month, search a place or add a past trip with **Record trip**. **Footprints** combines visits you confirmed with places you add yourself. Open a [pin on the map](docs/travel/ios-footprints-map.png) to review the date and note. You can log a place without location access.

## Interface languages

The interface is available in English, 简体中文, 繁體中文, 日本語, 한국어, Français and Español. It follows the browser or device language. Choose another one in setup or at the top of **Settings → AI**. The choice stays on the device. Guide replies and phrase meanings start in the interface language and can be changed separately. Translation itself supports many more languages. The privacy policy and the installation pages are not translated into every interface language.

## Run locally

Use a current Node.js version compatible with the workspace and the pnpm version in [package.json](package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL printed by Vite. The introduction is at `/welcome`. Returning visitors go directly to `/app`. For a production-style PWA, run `pnpm build` followed by `pnpm preview`. Offline reopening requires a successful first load and service worker installation.

The native iOS app uses Expo, React Native and custom Swift modules. On macOS with Xcode, CocoaPods and an iOS Simulator runtime installed, run `pnpm native-runtimes:prepare`, install pods in `apps/mobile/ios`, then run `pnpm ios:open`. Use the native workspace for MapKit, Apple Intelligence, speech, vision and CloudKit. Expo Web is a UI test surface.

## Choose how to run AI

| Settings → AI | What to provide |
| --- | --- |
| Remote | A compatible provider, model ID and credentials. DeepSeek Flash and V4 Pro are presets. No paid account or key is included. |
| Local server | An installed chat model such as Qwen3 on an OpenAI-compatible endpoint. Try `http://localhost:11434/v1` on the host. On iPhone, use the host’s reachable private-network address. Check the server’s own forwarding policy. |
| On device | A supported browser language model or an eligible iOS 26+ device with Apple Intelligence enabled. Language and device support vary. |

A dedicated Hy-MT3 or TranslateGemma translation service and a Qwen3-ASR transcription service can be configured separately. iOS also supports Apple Speech, Apple Vision and [downloadable recognition packs](.agents/mobile-model-assets.md). Speech recognition and OCR alone do not translate text.

**Data and network access.** Using an online service sends the relevant request to it without an additional app prompt. Web Search is a separate tool and can be used with a local model. The OS controls location, camera and microphone access. Web keeps the journal in your browser. On iOS, tap the cloud in Travel history or open **Settings → Data → iCloud for travel** to sync trips, footprints, pins and notes with your private iCloud database. It starts off. Saved conversations stay on each device. The journal is excluded from settings sync and encrypted settings transfers. Device and cloud copies have separate deletion controls. See the [privacy details](packages/tabitomo-core/src/legal.ts).

Web uses MapLibre GL JS and OpenFreeMap by default. **Show map** and **Pick on map** work without a key. Set the server-only `GEOAPIFY_API_KEY` in `.env.local` for Vite or in Pages Functions secrets for place search, travel estimates and nearby questions. An existing restricted `VITE_MAPKIT_TOKEN` selects MapKit JS unless `VITE_MAP_PROVIDER=maplibre`. See [map setup and coverage](docs/travel-assistant.md#map-behavior). This repository has no active managed deployment.

## Development

- [Travel architecture, platform differences and verification](docs/travel-assistant.md)
- [PWA and React app](src/travel) · [Expo app](apps/mobile/src/travel) · [Native MapKit and Foundation Models](apps/mobile/modules/tabitomo-travel/ios) · [Shared TypeScript core](packages/tabitomo-core/src/travel)
- [Adding or changing interface text](docs/travel-assistant.md#interface-languages)
- [Artwork and icon generation](docs/travel-artwork.md) · [iOS release checklist](docs/app-store/README.zh-CN.md)

```sh
pnpm typecheck
pnpm --dir packages/tabitomo-core exec tsc --noEmit
pnpm --dir apps/mobile typecheck
pnpm test:core
pnpm test:i18n
pnpm lint --max-warnings=0
pnpm test:mobile:parity-audit
pnpm test:mobile:web-smoke
pnpm build
pnpm exec playwright install
pnpm test:web:mapkit
pnpm test:web:geo
pnpm test:web:geo:pages
pnpm test:e2e
```

Code is distributed under [Apache-2.0](LICENSE). Buddy, the app icon and related proprietary artwork are subject to [NOTICE](NOTICE). Third-party models have their own terms.
