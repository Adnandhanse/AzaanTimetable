import 'package:flutter/services.dart';

/// Optional, reviewed translations are bundled with the APK, never downloaded.
/// No automatic fallback to a different language or edition.
class HadithLanguageAssets {
  HadithLanguageAssets._();

  static Future<Set<String>> _load() async {
    final manifest = await AssetManifest.loadFromAssetBundle(rootBundle);
    return manifest.listAssets().toSet();
  }

  static Future<Set<String>>? _cached;
  static Future<Set<String>> available() => _cached ??= _load();

  static String urduPath(String bookKey) => 'assets/hadith/urd_$bookKey.json';

  static String romanPath(String bookKey) =>
      'assets/hadith/roman_$bookKey.json';
}
