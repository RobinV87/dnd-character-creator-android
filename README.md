# Standalone Android Character Creator

Android Studio project containing The Basement's character creator and bundled rule data. Runs without a server or internet connection. Characters are stored on the device; open an offline character sheet, share a PDF or importable character file, and import files from the home screen. It does not sync with The Basement, and unfinished creator drafts are not retained. Uninstalling the app can remove local characters; share them as a backup first.

## Build and install

1. Install Android Studio and open this folder as a project. Allow it to download the Gradle plugin and Android SDK 35 when prompted. Use the embedded JDK 17.
2. Connect an Android phone with USB debugging, or start an emulator (Android 8.0/API 26 or newer).
3. Click Run, or use Build > Build Bundle(s) / APK(s) > Build APK(s). The debug APK is created at `app/build/outputs/apk/debug/app-debug.apk`.
4. Transfer and install the APK on the phone if not using Run. Android may ask you to allow installation from the source used to open it.

The ZIP contains source, not a prebuilt APK. First build requires internet for Android Studio dependencies. Character creation works offline. The Android updates screen uses the internet when you ask it to check for or download an update. Data and creator code are copied from the local The Basement project; review their licenses before distributing this app.

## Sideloading and updates

Download the APK from the [GitHub Releases](https://github.com/RobinV87/dnd-character-creator-android/releases).
Open it on an Android 8.0 or newer device and follow Android's installer prompts.

In the app, open **Android updates → Check for updates**. If a newer build is available,
**Download & install** verifies the download and opens Android's package installer.

For each published build, use a higher Android version code and retain the signing
key used for the previous build. Publish `character-creator-<versionCode>.apk`
and `update.json` together on the `android-builds` branch. The JSON
contains `versionCode`, `versionName`, and the lowercase APK `sha256` digest.

## Inventory storage

In a character sheet's **Inventory**, open an item's **Manage** menu to move it,
set its body placement, or register it as a custom bag. Known bags are registered
automatically. Expand **Contents** beneath a bag to see the items inside. A bag can have an optional
weight limit. Known item weights count toward that limit, with unweighed items
flagged separately. Ordinary carried bags add the weight of their contents
to the character's carried weight. A Bag of Holding counts at its fixed weight.

Use **Add off-person storage** for a cart, vehicle, or chest. Its contents stay
on the sheet, outside the character's carried weight. Move items between storage
and **On your person** as needed. Registered bags can move to off-person storage
with their contents.

## Share and import

Tap **Share** on a saved character. **Share PDF** creates a readable character
sheet. **Share character file** creates JSON with the character, combat state,
equipment, storage, and spells. Both exports omit the private journal.

On the receiving device, save the JSON attachment, open Character Creator,
and tap **Import**. Legacy JSON shares from this app also work. If the name is
already in use, Import saves a numbered copy.

## Character progression and backups

Open a sheet's **Overview** to edit a saved character or advance an existing
class. Level-up uses the bundled class data and keeps current equipment, XP,
spells, and journals. Add newly learned spells from the Spellbook catalog.

The **Combat** tab includes configurable weapon attacks, initiative, spell
attack and save DCs, and Hit Dice. Short rests restore pact slots. Long rests
restore HP, Hit Dice, and spell slots using the app's 2024 rest convention.

**Back up characters** exports the collection including private journals.
Restore it through **Import**. Restore adds copies of matching names so existing
characters are preserved. The creator saves one unfinished draft on the device.
