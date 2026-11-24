# Chess Corner Native

Expo / React Native port of the Chess Corner practice app in chessComAgainstAIClone.

## Run in Expo Go

    npm install
    npm start

Open the QR code in Expo Go on iOS or Android. This project does not require an Apple Developer account or a custom development build.

Maia 3 inference runs locally inside an Expo Go-supported WebView using the original project's pinned ONNX Runtime WebAssembly runtime. The model and runtime are bundled with the app and copied to app storage on first launch; no API or model download is needed. The app UI and chess rules remain React Native. A device with enough free memory for the 46 MB model is required. First Maia use can take a little time while the model is copied and initialized.

## Maia 3 and licensing

Maia is available at human-rating settings 1100, 1500, and 1900. Her model runs on-device. Model provenance, SHA-256, attribution, and license are recorded in THIRD_PARTY_NOTICES.md and licenses/maia3/. Maia 3 model/weights are under AGPL-3.0; review those terms before redistribution.

## Features

- Touch chessboard, legal move highlighting, and full chess.js rules.
- Maia 3 at 1100 / 1500 / 1900; six additional practice-bot levels.
- Side selection, move history review, takeback, hints, local autosave, and Maia attribution/credits.
- No account or backend.

npm run typecheck checks TypeScript. npx expo export --platform ios and npx expo export --platform android check the Expo JavaScript bundles.