# Offline Hadith translations — local QA patch

This package uses the last supplied Flutter manifest (version 1.0.0+19, with in_app_review 2.0.12 and package_info_plus 8.3.1). It adds asset declarations only. If your own manifest has since changed, keep the current version/dependencies and merge the ten new asset declarations rather than downgrading it.

Extract the ZIP into the repository root and replace the included files; do not remove other repository files. No PowerShell or generator is needed. The package does not change Firebase, AI backend, keystore, workflows, or Play Review code.

## Datasets

- Seven Roman Urdu editions plus Urdu editions of Musnad Ahmad (source IDs 1–1374, partial) and Sunan ad-Darimi are converted from the publicly available HsnSaboor/hadith-api-toon dataset: https://github.com/HsnSaboor/hadith-api-toon/tree/cb9deed428f2fd48d6ee764e12df5e26072167f8
- Source repository README describes its license as the Unlicense, and identifies upstream contributors (including fawazahmed0/hadith-api, al-hadees.com, Sunnah.com and AhmedBaset/hadith-json). The original translators' and publishers' redistribution permissions have not been independently confirmed. This is a local QA package; obtain any necessary permission and content review before public redistribution/Play Store release.
- Muwatta Malik Urdu is preserved from the user's existing supplied hadith-api Urdu and Arabic editions (1,889 records; 1,614 with Urdu text; 1,575 with both Urdu and Arabic).
- Imported data is a separate source edition; chapter titles, numbers and totals can differ from existing app editions. Source translations and Arabic are paired only by identical book, source section and hadith ID. Rows with missing/malformed/duplicate IDs or clearly invalid/missing translation are excluded. The original six Urdu, English and Arabic editions remain unchanged.
- The source translation is not individually scholar-reviewed. No grades have been inferred. Musnad Ahmad and Darimi Roman Urdu are still pending: do not label generated text as a verified translation. No machine-generated Roman translation was added in this patch.
- Previous partial Urdu source records that are empty remain disclosed, not filled artificially.
- The included Flutter test checks the actual bundled asset files and their counts. Dart syntax formatting, JSON structural validation and YAML asset registration were checked locally; full Flutter/Android build must still run in CI.
