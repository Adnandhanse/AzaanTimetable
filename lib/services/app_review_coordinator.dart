import 'dart:async';

import 'package:flutter/material.dart';

import 'app_review_service.dart';

/// Observes only the main UI engine. Notification/foreground-service engines
/// never start it. Does not modify routes, alarms, or the daily reminder.
class AppReviewCoordinator with WidgetsBindingObserver {
  AppReviewCoordinator._();
  static final instance = AppReviewCoordinator._();

  bool _started = false;
  bool _countedInitialOpen = false;
  Stopwatch? _background;
  static const minimumBackground = Duration(seconds: 10);
  BuildContext? _homeContext;
  Timer? _timer;

  /// Start after runApp; count one initial foreground session, never rebuilds.
  void start() {
    if (_started || !AppReviewService.isAndroidDevice) return;
    _started = true;
    WidgetsBinding.instance.addObserver(this);
    if (WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
      _foreground();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) {
      _background ??= Stopwatch()..start();
    }
    if (state == AppLifecycleState.resumed) {
      _foreground();
    } else {
      _timer?.cancel();
    }
  }

  void _foreground() {
    // Ignore temporary focus loss and very brief system interruptions.
    // A cold launch, or a genuine return after at least 10s in the
    // background, counts as one open. Use monotonic time for the pause.
    final returned =
        (_background?.elapsed ?? Duration.zero) >= minimumBackground;
    _background = null;
    if (!_countedInitialOpen || returned) {
      _countedInitialOpen = true;
      unawaited(AppReviewService.instance.recordOpen());
      _schedule();
    }
  }

  /// Called when the existing daily verse/hadith dialog has finished and the
  /// Home screen is mounted. The prompt is never stacked on another dialog.
  void homeReady(BuildContext context) {
    if (!AppReviewService.isAndroidDevice || !context.mounted) return;
    start();
    _homeContext = context;
    _schedule();
  }

  void homeDisposed(BuildContext context) {
    if (!identical(_homeContext, context)) return;
    _timer?.cancel();
    _homeContext = null;
  }

  bool _canPrompt() {
    final context = _homeContext;
    if (context == null ||
        !context.mounted ||
        WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
      return false;
    }
    try {
      return ModalRoute.of(context)?.isCurrent == true;
    } catch (_) {
      return false;
    }
  }

  void _schedule() {
    _timer?.cancel();
    if (!_canPrompt()) return;
    // Give the Home screen time to settle. Don't interrupt onboarding, a
    // reader, admin flow, alarm screen, or a different route.
    _timer = Timer(const Duration(seconds: 6), () {
      if (_canPrompt()) {
        unawaited(
          AppReviewService.instance.maybeRequestReview(canPrompt: _canPrompt),
        );
      }
    });
  }
}
