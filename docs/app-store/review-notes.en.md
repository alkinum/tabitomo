# App Review notes

The following description can be copied to Review Notes after the dedicated review connection has been provisioned. Do not paste this preparation heading or leave a placeholder credential in App Store Connect.

tabitomo is a native React Native translation client for iPhone and iPad. It supports text translation, language explanations, quick language questions, speech recognition, photo OCR and image translation. There is no tabitomo account, in-app purchase, subscription, advertising, public content feed or user-to-user messaging. Users supply an existing compatible AI service connection; third-party service charges are separate. The app does not sell API credits or direct users to purchase them.

For full review access, we provide a dedicated, limited-scope test connection through the App Review Information field or attachment. Open Manual setup → General AI and enter the provided endpoint, API key and model, then save. The connection must support both text and image input. Where OCR or transcription use a separate service, the supplied configuration includes those connections as well. The reviewers should not need to purchase an account or create a personal provider key. No secret is embedded in the app or public repository.

Suggested review steps:

1. On launch, open Privacy policy in setup to read the bundled policy without signing in. Set up later opens the workspace; Settings is always available.
2. Configure the supplied review connection. Select English and Japanese, enter “Where is the station?”, and explicitly allow data sharing when prompted. Permission is scoped to the displayed recipient and data type for this app session. Cancel results in no provider request.
3. Use Explain for a phrase and Q&A for a language question. Copy or listen to the result. Verify the selected AI service is used.
4. Select a photo or photograph a sign; approve camera access only when prompted. Image sending needs separate permission. Switch between direct image translation and OCR as appropriate to the supplied configuration.
5. Use Speech for a short phrase. Standard Apple Speech may contact Apple and requires sharing consent and system permission. Local recognition stays on device where supported; recognized text needs a separate consent before translation. No background audio entitlement is requested.
6. In Settings → Data, open the privacy controls, reset sharing permissions, and retry a request. Delete saved settings removes local keys and turns off iCloud settings sync. Delete iCloud copy removes the remote settings even when sync is off, with a visible error if the network/account is unavailable. Other signed-in devices must also disable sync to prevent re-upload.
7. Private iCloud settings sync is enabled by default, including API keys in a CloudKit encrypted field; it can be disabled before saving. Downloaded models are stored locally and are not synced. Settings may be transferred in a password-encrypted file or QR code.

Translation requires a configured provider. Downloadable local OCR/speech recognition does not imply a fully offline translator. AI output can be inaccurate. The interface is currently English. The native app is not a website wrapper. The website product page is separate at /welcome and the Web app at /app.

## Internal preparation — exclude from the submitted notes

- Provision a revocable review-only key and working text/vision model, with enough quota and no IP restriction that blocks Apple. Provide endpoint/model/key privately in App Store Connect. If importing an encrypted `.ttconfig`, provide its password privately as well.
- Verify the same submitted binary with these connections; provide any network/region restrictions explicitly. Review access must remain available throughout review.
- Run synthetic live probes only in a controlled credentials environment:
  `TABITOMO_PROVIDER_SMOKE_CONSENT=1 TABITOMO_PROVIDER_SMOKE_REQUIRED=all pnpm test:provider-smoke`.
- Use `.agents/ios-real-device-qa.md` and the report validator. Simulator mock data and a recording of the app do not replace functional review access. Physical Release builds no longer accept QA smoke links; use signed development QA for automated diagnostics and manually test the matching TestFlight build.
- Review name, phone and email are intentionally omitted per the current task scope.
