export const ISSUE_URL = 'https://github.com/alkinum/tabitomo/issues';
export const SUPPORT_URL = ISSUE_URL;
export const PRIVACY_UPDATED = '2027-01-01';
export const SERVICE_DISCLOSURE = 'Saving enables the services you choose. When used, your provider receives the relevant text, trip context or media. Web Search sends the query and area to DeepSeek.';

export const PRIVACY_SECTIONS = [
  {
    title: 'Planning and travel data',
    body: 'You can create and edit trips without AI, a location fix or a tabitomo account. Your device or browser stores your trips, footprints, addresses, pins, schedules, visit and departure times, skipped stops, notes and saved conversations. These are excluded from settings sync and exports. A planned stop becomes a footprint only when you record a visit. Guide conversations, search results and live travel estimates stay in memory unless you add a place or save a conversation. tabitomo has no travel-history server, advertising or analytics SDK.',
  },
  {
    title: 'Optional travel sync on iOS',
    body: 'Sync trips and footprints is off by default. Turning it on in Settings → Data merges trips, stops, addresses, schedules, travel modes, check-ins, skipped stops, saved pins including precise coordinates, footprints and notes with your private iCloud database. Changes and individual deletions sync across devices using that account. Random identifiers for deleted items prevent an offline device from restoring them. Your account binding and sync choice stay in Keychain on this device. Saved conversations and live location updates are excluded. The Web journal stays in this browser.',
  },
  {
    title: 'Location and maps',
    body: 'In Plan, Use location checks your position periodically while the day is visible. Nearby stop reminders run on this device. You can stop updates at any time. Guide, travel comparisons and Use my location in a footprint request a single fix. In a footprint the pin is saved only when you save the entry. We do not track you in the background. City lookup uses coordinates rounded to two decimals. The Web map requests visible regions from OpenFreeMap. With Geoapify enabled, place searches, nearby questions and route checks send the relevant area, place query, category, coordinates or travel mode through this site to Geoapify. Route estimates and nearby searches can use precise selected pins or your current position when you request them. The iOS app, optional Apple map on the Web and Apple Maps links share relevant places, coordinates, map regions or travel modes with Apple and its regional providers. You can type an area or plan manually instead. The app does not automatically log places you pass.',
  },
  {
    title: 'AI and Web Search',
    body: 'Using an online service sends data to that service without a separate app confirmation for each request. The selected model can receive your question, recent turns, language, scene, selected area, day, schedule, stop names, which stops you marked visited, nearby result names, distances, estimated walking times and search excerpts. The guide rounds device coordinates to two decimals and excludes recorded visit and departure times, your footprint log, trip and stop notes, visit notes and street address fields. Web Search sends the question and relevant area, date, scene, stop or candidate names to DeepSeek. If a city is unavailable, it can include the visible rounded location. Text you enter may itself contain sensitive information. Turning off Web Search stops new searches. Cancelling a request cannot recall data already sent.',
  },
  {
    title: 'Translation, images and audio',
    body: 'Translation can run as you type. Text, transcripts, language instructions, selected images or recorded audio go to the configured translation, OCR, vision or speech service as needed. Apple Vision, installed speech and OCR models and supported on-device text models process their inputs on this device. Browser speech and standard Apple Speech may use network services. Local recognition can still be followed by online translation. Text playback uses system voices. Separate model overrides stay active when you change the main model.',
  },
  {
    title: 'Services and permissions',
    body: 'The camera, microphone, speech recognition, local network and location are optional system permissions. Change them in system or browser settings. The photo and file pickers give the app access to the items you choose. A local server can forward requests elsewhere. HTTP on a local network is unencrypted. Use a trusted host and network. Model downloads contact the file host, including Hugging Face for native models. Providers receive connection information such as your IP address and, where required, the API key for that service. Routers such as OpenRouter can forward requests to the model provider. Fees, retention, training and processing regions depend on the service and account.',
  },
  {
    title: 'Settings and storage',
    body: 'On iOS, settings and API keys are stored in Keychain. Private iCloud settings sync is enabled by default and includes keys in an encrypted CloudKit field. Turn it off before saving in Settings → Data. tabitomo does not receive your iCloud credentials. On the Web, settings and keys are kept in browser local storage. A local visit flag opens the app on repeat visits. Visit /welcome for the introduction. Temporary images or audio may remain in cache until cleared. Installed models remain until removed.',
  },
  {
    title: 'Deletion and exports',
    body: 'In Settings → Data → Privacy, Delete travel data removes local trips, footprints and saved conversations and turns off travel sync here. Delete saved settings removes local settings and API keys and turns off settings sync. On iOS use Delete iCloud travel copy or Delete iCloud settings separately to replace the corresponding cloud data with an empty deletion marker. Other devices pause that sync when they reconnect and keep local copies. Re-enabling sync may upload a local copy. Failed cloud deletions can be retried. Uninstalling may leave Keychain and iCloud data. Remove offline models in Settings → Offline or clear site data on the Web. Delete exported configuration files and QR codes separately. They contain encrypted keys. Contact providers directly to revoke keys or request deletion of their logs.',
  },
  {
    title: 'Help and changes',
    body: 'Use the project issue tracker for help. Never post personal information, routes, keys, recordings, photos or configuration files in public issues. We do not sell your content or use it for advertising tracking. Check important translations, place details, hours and routes before relying on them. This policy will be updated when data practices change.',
  },
] as const;
