import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:in_app_review/in_app_review.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

/// One local review opportunity for each Android installation.
/// All state is local to this device. No Firebase reads/writes or analytics.
class AppReviewService {
  AppReviewService({
    required Future<SharedPreferences> Function() preferences,
    required Future<DateTime?> Function() installationDate,
    required Future<bool> Function() isAvailable,
    required Future<void> Function() requestReview,
    required bool Function() isAndroid,
    DateTime Function()? clock,
  }) : _preferences = preferences,
       _installationDate = installationDate,
       _isAvailable = isAvailable,
       _requestReview = requestReview,
       _isAndroid = isAndroid,
       _clock = clock ?? DateTime.now;

  static bool get isAndroidDevice =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  static final AppReviewService instance = AppReviewService(
    preferences: SharedPreferences.getInstance,
    // On Android, PackageInfo.installTime is PackageManager.firstInstallTime.
    // It survives normal upgrades but changes on a fresh installation.
    installationDate: () async =>
        (await PackageInfo.fromPlatform()).installTime,
    isAvailable: () => InAppReview.instance.isAvailable(),
    requestReview: () => InAppReview.instance.requestReview(),
    isAndroid: () => isAndroidDevice,
  );

  @visibleForTesting
  static const stateKey = 'islamconnect_play_review_state_v1';
  static const minimumAge = Duration(days: 7);
  static const minimumOpens = 5;

  final Future<SharedPreferences> Function() _preferences;
  final Future<DateTime?> Function() _installationDate;
  final Future<bool> Function() _isAvailable;
  final Future<void> Function() _requestReview;
  final bool Function() _isAndroid;
  final DateTime Function() _clock;

  // Serializes foreground events and the eligibility/claim operation. No
  // duplicate automatic requests even if two callbacks arrive together.
  Future<void> _queue = Future<void>.value();

  Future<void> _serial(Future<void> Function() action) {
    final next = _queue.then((_) async {
      try {
        await action();
      } catch (_) {
        debugPrint('Play review unavailable; app functionality unchanged.');
      }
    });
    _queue = next;
    return next;
  }

  Future<(_ReviewState, SharedPreferences)?> _load() async {
    if (!_isAndroid()) return null;

    final installed = await _installationDate().timeout(
      const Duration(seconds: 5),
    );
    // Fail closed: do not estimate age or trigger early if native install
    // metadata is unavailable or the device clock is obviously invalid.
    if (installed == null ||
        installed.millisecondsSinceEpoch <= 0 ||
        installed.isAfter(_clock())) {
      return null;
    }
    final prefs = await _preferences().timeout(const Duration(seconds: 5));
    await prefs.reload().timeout(const Duration(seconds: 5));
    final installedMs = installed.millisecondsSinceEpoch;
    final raw = prefs.getString(stateKey);
    if (raw == null) return (_ReviewState(installedMs, 0, false), prefs);

    final saved = _ReviewState.decode(raw);
    // A restored backup can carry the old installation's preferences.
    // Distinguish a reinstall from an ordinary app update by firstInstallTime.
    if (saved.installMs != installedMs) {
      return (_ReviewState(installedMs, 0, false), prefs);
    }
    return (saved, prefs);
  }

  /// Called once per cold launch or a real background-to-foreground session.
  /// Counts are capped at five, because only that threshold is needed.
  Future<void> recordOpen() => _serial(() async {
    final loaded = await _load();
    if (loaded == null) return;
    final (state, prefs) = loaded;
    if (state.attempted || state.opens >= minimumOpens) return;
    await prefs.setString(
      stateKey,
      _ReviewState(state.installMs, state.opens + 1, false).encode(),
    );
  });

  /// Requests the official native review only once, after satisfying both
  /// thresholds. The caller supplies a live, foreground/route safety check.
  ///
  /// The attempt is persisted BEFORE checking Play availability or requesting
  /// the dialog. Quota suppression, cancellation, errors, and unsupported
  /// devices cannot cause repeated automatic requests.
  Future<void> maybeRequestReview({required bool Function() canPrompt}) =>
      _serial(() async {
        if (!canPrompt()) return;
        final loaded = await _load();
        if (loaded == null) return;
        final (state, prefs) = loaded;
        final installed = DateTime.fromMillisecondsSinceEpoch(state.installMs);
        if (state.attempted ||
            state.opens < minimumOpens ||
            _clock().difference(installed) < minimumAge ||
            !canPrompt()) {
          return;
        }

        final claimed = await prefs.setString(
          stateKey,
          _ReviewState(state.installMs, state.opens, true).encode(),
        );
        // If persistence failed, do not call Play at all. Also recheck the
        // route because a user could navigate or background during a write.
        if (!claimed || !canPrompt()) return;

        final available = await _isAvailable().timeout(
          const Duration(seconds: 5),
        );
        if (!available || !canPrompt()) return;
        // Completion does not mean a rating/review was written or shown.
        await _requestReview().timeout(const Duration(minutes: 2));
      });

  /// A permanent button should open the listing, not requestReview(), since
  /// Google may silently suppress the latter due to its display quota.
  static Future<bool> openPlayStoreListing() async {
    if (isAndroidDevice) {
      try {
        await InAppReview.instance.openStoreListing().timeout(
          const Duration(seconds: 5),
        );
        return true;
      } catch (_) {
        // Devices without a usable Play Store can still open the web listing.
      }
    }
    try {
      return await launchUrl(
        Uri.parse(
          'https://play.google.com/store/apps/details?id=com.adnandhanse.islamconnect',
        ),
        mode: LaunchMode.externalApplication,
      ).timeout(const Duration(seconds: 5));
    } catch (_) {
      return false;
    }
  }
}

class _ReviewState {
  const _ReviewState(this.installMs, this.opens, this.attempted);

  final int installMs;
  final int opens;
  final bool attempted;

  // Use one preference value so the installation identity, count and attempt
  // are never reset via a partially completed series of separate writes.
  String encode() => jsonEncode({
    'installMs': installMs,
    'opens': opens,
    'attempted': attempted,
  });

  factory _ReviewState.decode(String raw) {
    final value = jsonDecode(raw);
    if (value is! Map<String, dynamic>) {
      throw const FormatException('Invalid review preference');
    }
    final installed = value['installMs'];
    final count = value['opens'];
    final attempted = value['attempted'];
    if (installed is! int ||
        installed <= 0 ||
        count is! int ||
        count < 0 ||
        count > AppReviewService.minimumOpens ||
        attempted is! bool) {
      // Do not reset corrupt state: doing so could prompt a second time.
      throw const FormatException('Invalid review preference');
    }
    return _ReviewState(installed, count, attempted);
  }
}
