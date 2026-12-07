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

## Build and install on a Google Pixel

This repository can produce a self-contained Android APK. The finished app includes its JavaScript bundle, chess assets, and Maia runtime; it does not need Expo Go, a Metro server, or an internet connection after installation.

### Create the APK

From the project root in PowerShell:

    npm run typecheck
    npm run android:release:apk

The installable file is generated at:

    android/app/build/outputs/apk/release/app-release.apk

The APK is signed with the Android debug certificate that is already configured in this project. That is fine for direct installation on your own Pixel. Keep the same certificate for future upgrades, otherwise Android will require you to uninstall the existing app before installing a new build. This certificate is not suitable for publishing to Google Play; create and protect a private release keystore before Play Store distribution.

### Install using Android Studio

1. On the Pixel, enable **Developer options**: open **Settings > About phone**, then tap **Build number** seven times and enter your device PIN when asked.
2. Open **Settings > System > Developer options**, then enable **USB debugging**.
3. Connect the Pixel to the computer with a data-capable USB cable and accept the **Allow USB debugging** prompt on the phone.
4. In Android Studio, select the Pixel in the device selector and run the `app` configuration. Android Studio will build and install the app.

### Install the generated APK from PowerShell

With USB debugging enabled and the Pixel connected:

    adb devices
    adb install -r android/app/build/outputs/apk/release/app-release.apk

`adb devices` should list one device as `device`. If it shows `unauthorized`, unlock the phone and accept the debugging prompt. `-r` updates an existing install while retaining app data.

### Install by copying the APK to the phone

Copy `app-release.apk` to the Pixel (for example, through USB File Transfer or Google Drive), tap it in the Files app, then approve the install-source permission if Android asks. Android will show the app as **Chess Corner** when installation finishes.

If the phone reports that the package conflicts with an existing app, uninstall the old Chess Corner installation first or rebuild with the certificate that signed it.