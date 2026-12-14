# KPSC Self-Study Android APK Release Guide

The Capacitor Android app lives in [apps/android/](../apps/android/) with permanent Package ID `com.emilsamthomas.kpscselfstudy` (`minSdk 24`, Android 7.0+).

> **Important Security Rule:** Every future release APK **must** be signed with the **same persistent `.jks` keystore** so Android upgrades users cleanly in-place without wiping local `localStorage` / IndexedDB study streaks and Mistake Vault history. Keep your `.jks` file backed up securely outside Git (never commit `.jks` or `.keystore` files).

---

## One-Time Keystore & GitHub Secrets Setup

1. **Generate a private release keystore locally** (requires JDK `keytool` / Android Studio JDK):

   ```powershell
   keytool -genkey -v `
     -keystore "$HOME\kpsc-release.jks" `
     -alias kpsc-upload `
     -keyalg RSA -keysize 2048 -validity 10000
   ```

2. **Copy Base64 of the keystore onto your clipboard (Windows PowerShell):**

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\kpsc-release.jks")) | Set-Clipboard
   ```

3. **Add 4 Secrets in GitHub** (`https://github.com/emilsamthomas/KPSC/settings/secrets/actions`):
   - `ANDROID_KEYSTORE_BASE64`: Paste the Base64 string from step 2
   - `ANDROID_KEYSTORE_PASSWORD`: Your keystore password from step 1
   - `ANDROID_KEY_ALIAS`: `kpsc-upload`
   - `ANDROID_KEY_PASSWORD`: Your key password from step 1

---

## Publishing a Release APK

Once the 4 secrets are saved in GitHub, cutting any `v*` tag automatically builds, signs, checksums, and attaches `KPSC-Self-Study-vX.Y.Z.apk` to **GitHub Releases**, and [https://kpsc-self-study.web.app/app](https://kpsc-self-study.web.app/app) automatically surfaces the direct `.apk` download link + in-app update alert:

```powershell
git tag v1.0.0
git push origin v1.0.0
```

You can also run a test build anytime via **GitHub → Actions → Build & Release Android APK → Run workflow**.
