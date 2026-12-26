# Deal Watch for Android (test app)

Finds out whether a phone can take over the price checks from the browser extension. It opens a list of
product pages in an invisible browser page (Android's WebView), reads the price and the size with the
extension's own [`extract.js`](../extract.js), and shows what worked per shop.

It is built on the owner's Android app template: Kotlin, Compose, Material 3, Android 12 and up.

## What it does
- **Check now** checks all links and keeps going when the screen is locked.
- **Daily check** does the same every day after the time you set, while the phone is charging and on
  Wi-Fi. Android picks the exact moment and may split the round in parts. After a restart of the phone,
  open the app once to plan it again.
- Tapping a shop opens its page. **Read page** reads it as it is on the screen, for example after a robot
  check that you answered yourself. The app never tries to get around such a check, and it doesn't
  pretend to be another browser.
- **Share results** gives a text with one line per shop.

## The links
`app/links/links.tsv`, one link per line, is personal and not in git. `links.example.tsv` shows the format.
The links become part of the APK, so don't publish an APK built with your own list.

## Permissions
Internet and network state (open the pages), foreground service and wake lock (go on with the screen
off), notifications (show progress). Results stay on the phone until you share them.

## Build
JDK 21 and the Android SDK (platform 37) are needed.
```sh
cd android
./gradlew testDebugUnitTest lintDebug assembleDebug
```
The APK is `app/build/outputs/apk/debug/app-debug.apk`.
