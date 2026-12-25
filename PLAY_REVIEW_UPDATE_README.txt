ISLAM CONNECT — OFFICIAL GOOGLE PLAY IN-APP REVIEW

What this implements
--------------------
- Official in_app_review 2.0.12 API, no custom rating popup, no Firebase,
  tracking service or paid API.
- Uses Android's actual PackageManager.firstInstallTime through
  package_info_plus 8.3.1 (not the first launch of this update).
- Requires at least 7 elapsed days (168 hours) and 5 counted foreground
  sessions. Opens are counted from the installation of this feature:
  one cold launch, plus returns after at least 10 seconds in true background.
  Rebuilds and brief temporary focus interruptions do not count.
- The one-time attempt is recorded in a single SharedPreferences record
  BEFORE availability/requestReview. Subsequent opens, app upgrades,
  API failure, suppression by quota and dismissal do not reattempt.
  A different firstInstallTime resets restored preferences after reinstall.
  Clearing app storage can erase the local history, as with any preference.
- Home must be the top route in the foreground; the six-second settling
  timer starts after the existing daily Hadith/Quran reminder finishes.
  No prompt on setup, other readers, admin routes or alarm screens.
- The permanent Settings tile opens the official store listing with
  openStoreListing, using the HTTPS listing if the native call fails.
- Native Google UI decides whether the dialog appears and which controls
  (rating stars, optional written review) are available. The app cannot
  observe who rated/reviewed, guarantee a prompt, or submit reviews.
- Android only for automatic review; no startup or Firebase blocking.

Apply WITHOUT overwriting uncommitted user changes
-------------------------------------------------
1. First apply any earlier design patches you still intend to use.
2. Extract this ZIP directly into the AzaanTimetable repository ROOT.
   Allow folders to merge. It only contains new source/test/workflow files,
   this README and the merge script. It does NOT replace your current
   main.dart, home_screen.dart, settings_screen.dart or pubspec.yaml.
3. Open PowerShell in that repo root:
      py scripts\apply_in_app_review.py --check
      py scripts\apply_in_app_review.py
   On macOS/Linux use python3 scripts/apply_in_app_review.py.
   If Python launcher isn't available on Windows, try python instead of py.
   The script preflights all four target files before writing. If a design
   changed the expected anchors, the merge stops and no existing files are
   edited. Do not replace a newer screen with an older file.
   Re-running is safe; it does not add duplicate code.
4. Review git diff, commit and push after any same-commit AI QA is complete.
   The script preserves your current version, assets, all other settings,
   home design, AI code and existing workflow. Do not commit this during a
   same-SHA AI QA run because any new commit changes the SHA.
5. In GitHub Actions, run the new Play In-App Review Validation workflow.
   It uses Flutter 3.35.7 and runs 19 tests (15 policy, 3 widget, 1 integration
   compile check). It does not deploy or use signing keys/Firebase.
   Then run the existing Build Android APK workflow. These are the actual
   release gates, not assumed pass results. For native review verification,
   use a Google Play internal test build installed on an eligible Android
   device/account. Test installation aging/open count via unit tests; do
   not create a production bypass. A sideloaded APK may show no review UI.

Existing files the safe script updates (exact paths)
-----------------------------------------------------
pubspec.yaml
lib/main.dart
lib/screens/home_screen.dart
lib/screens/settings_screen.dart

New repository files
--------------------
lib/services/app_review_service.dart
lib/services/app_review_coordinator.dart
lib/widgets/rate_us_tile.dart
test/app_review_service_test.dart
test/rate_us_tile_test.dart
test/app_review_integration_test.dart
scripts/apply_in_app_review.py
.github/workflows/play-review-validation.yml

Compatibility / validation carried out
-------------------------------------
- Inspected the actual published package manifests and Android plugin
  source for the pinned versions. In-app review uses Google Play Review
  2.0.2, SDK 35, min SDK 21, Kotlin 2.1.0; package_info_plus requires Flutter
  >=3.19, Dart >=3.3, SDK 34, Java 17, AGP >=8.3. Existing repository workflow
  uses Flutter 3.35.7 / Dart 3.9.2, Java 17, SDK 36, min SDK 24,
  AGP 8.10.1, Kotlin 2.2.0 and Gradle 8.11.1 in the saved baseline.
- Dart 3.9.2 formatter successfully parsed and formatted all six new Dart
  files and parsed all three merged Dart files.
- Merge script checked: exactly four edited files, idempotency, version
  preservation, pending design markers preserved, conflict stops before
  any write. Previously delivered Hadith design files were byte-identical.
- YAML workflow and updated pubspec parsed successfully.
- Flutter bootstrap was stopped by an environment security guard, so
  pub resolution, Flutter test execution and actual signed APK build
  were NOT verified here. No tests are reported as passed merely because
  they were written. The manual workflow is provided to validate them.
