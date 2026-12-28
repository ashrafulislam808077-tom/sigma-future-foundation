# Sigma Future Foundation Android app

This Android project wraps the existing live website in a WebView. It does not
copy, initialize, or modify `data.json`; the website's existing server remains
the source of API responses and stored data.

## Requirements

- Android Studio with Android SDK 35
- A deployed website with a reachable HTTPS URL and its Node.js API server running

The app must use the live website URL because its API endpoints are relative
(`/api/...`). An APK pointed at a local computer address will not work for users
outside that network.

## Build a debug APK

Open this `android` folder in Android Studio and use its Gradle sync/build tools,
or run from this folder:

```powershell
gradle assembleDebug -PwebsiteUrl=https://your-live-domain.example
```

The generated APK is at `app/build/outputs/apk/debug/app-debug.apk`.
Replace the example URL with the actual HTTPS URL serving this website and API.
Gradle intentionally refuses to build without a valid HTTPS URL.

To create a release APK for distribution, configure a signing key in Android
Studio's **Build > Generate Signed Bundle / APK** workflow. Do not commit the
signing key or its passwords.
