# Standalone Android Character Creator

Android Studio project containing The Basement's character creator and bundled rule data. Runs without a server or internet connection. Characters are stored on the device; view and share their JSON from the home screen. It does not sync with The Basement, and it does not provide a full editable character sheet or resume unfinished drafts. Uninstalling the app can remove local characters; share them as a backup first.

## Build and install

1. Install Android Studio and open this folder as a project. Allow it to download the Gradle plugin and Android SDK 35 when prompted. Use the embedded JDK 17.
2. Connect an Android phone with USB debugging, or start an emulator (Android 8.0/API 26 or newer).
3. Click Run, or use Build > Build Bundle(s) / APK(s) > Build APK(s). The debug APK is created at `app/build/outputs/apk/debug/app-debug.apk`.
4. Transfer and install the APK on the phone if not using Run. Android may ask you to allow installation from the source used to open it.

The ZIP contains source, not a prebuilt APK. First build requires internet for Android Studio dependencies. The app itself requires no network permission. Data and creator code are copied from the local The Basement project; review their licenses before distributing this app.
