import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:masjid_alarm_app/services/app_review_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late DateTime install;
  late DateTime now;
  late int availabilityCalls;
  late int reviewCalls;
  late bool available;
  late bool throwAvailability;
  late bool throwReview;
  late bool android;
  late bool metadataAvailable;

  AppReviewService service() => AppReviewService(
    preferences: SharedPreferences.getInstance,
    installationDate: () async => metadataAvailable ? install : null,
    isAvailable: () async {
      availabilityCalls++;
      if (throwAvailability) throw StateError('Availability failure');
      return available;
    },
    requestReview: () async {
      reviewCalls++;
      if (throwReview) throw StateError('Review API failure');
    },
    isAndroid: () => android,
    clock: () => now,
  );

  Future<void> openTimes(AppReviewService s, int n) async {
    for (var i = 0; i < n; i++) {
      await s.recordOpen();
    }
  }

  Future<Map<String, dynamic>?> saved() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(AppReviewService.stateKey);
    return raw == null ? null : jsonDecode(raw) as Map<String, dynamic>;
  }

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    install = DateTime.utc(2026, 1, 1);
    now = install.add(const Duration(days: 7));
    availabilityCalls = 0;
    reviewCalls = 0;
    available = true;
    throwAvailability = false;
    throwReview = false;
    android = true;
    metadataAvailable = true;
  });

  test('first open records actual install identity and open count', () async {
    final s = service();
    await s.recordOpen();
    expect(await saved(), {
      'installMs': install.millisecondsSinceEpoch,
      'opens': 1,
      'attempted': false,
    });
  });

  test('seven days alone is not enough (four opens)', () async {
    final s = service();
    await openTimes(s, 4);
    await s.maybeRequestReview(canPrompt: () => true);
    expect(availabilityCalls, 0);
    expect(reviewCalls, 0);
    expect((await saved())!['attempted'], false);
  });

  test('five opens alone are not enough (one millisecond early)', () async {
    now = now.subtract(const Duration(milliseconds: 1));
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => true);
    expect(availabilityCalls, 0);
    expect(reviewCalls, 0);
    expect((await saved())!['attempted'], false);
  });

  test('exactly seven days and five opens requests once', () async {
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => true);
    expect(availabilityCalls, 1);
    expect(reviewCalls, 1);
    expect((await saved())!['attempted'], true);
  });

  test('concurrent eligibility checks never double request', () async {
    final s = service();
    await openTimes(s, 5);
    await Future.wait([
      s.maybeRequestReview(canPrompt: () => true),
      s.maybeRequestReview(canPrompt: () => true),
      s.maybeRequestReview(canPrompt: () => true),
    ]);
    expect(availabilityCalls, 1);
    expect(reviewCalls, 1);
  });

  test('later starts and app updates retain the one-time attempt', () async {
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => true);
    now = now.add(const Duration(days: 30));
    final restarted = service();
    await openTimes(restarted, 8);
    await restarted.maybeRequestReview(canPrompt: () => true);
    expect(availabilityCalls, 1);
    expect(reviewCalls, 1);
    expect((await saved())!['attempted'], true);
  });

  test(
    'unavailable Play API consumes attempt without showing custom UI',
    () async {
      available = false;
      final s = service();
      await openTimes(s, 5);
      await s.maybeRequestReview(canPrompt: () => true);
      available = true;
      await s.maybeRequestReview(canPrompt: () => true);
      expect(availabilityCalls, 1);
      expect(reviewCalls, 0);
      expect((await saved())!['attempted'], true);
    },
  );

  test('availability exception is nonfatal and not retried', () async {
    throwAvailability = true;
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => true);
    throwAvailability = false;
    await s.maybeRequestReview(canPrompt: () => true);
    expect(availabilityCalls, 1);
    expect(reviewCalls, 0);
    expect((await saved())!['attempted'], true);
  });

  test('review exception is nonfatal and not retried', () async {
    throwReview = true;
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => true);
    throwReview = false;
    await s.maybeRequestReview(canPrompt: () => true);
    expect(availabilityCalls, 1);
    expect(reviewCalls, 1);
    expect((await saved())!['attempted'], true);
  });

  test('unsafe route does not consume the opportunity', () async {
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => false);
    expect((await saved())!['attempted'], false);
    await s.maybeRequestReview(canPrompt: () => true);
    expect(reviewCalls, 1);
  });

  test('restored old prefs reset for a new install, not update', () async {
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => true);
    install = now;
    final reinstalled = service();
    await reinstalled.recordOpen();
    expect(await saved(), {
      'installMs': install.millisecondsSinceEpoch,
      'opens': 1,
      'attempted': false,
    });
    await reinstalled.maybeRequestReview(canPrompt: () => true);
    expect(reviewCalls, 1);
    now = now.add(const Duration(days: 7));
    await openTimes(reinstalled, 4);
    await reinstalled.maybeRequestReview(canPrompt: () => true);
    expect(reviewCalls, 2);
  });

  test('unknown install timestamp skips automatic request', () async {
    metadataAvailable = false;
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => true);
    expect(availabilityCalls, 0);
    expect(await saved(), isNull);
  });

  test('clock earlier than installation skips automatic request', () async {
    now = install.subtract(const Duration(seconds: 1));
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => true);
    expect(reviewCalls, 0);
    expect(await saved(), isNull);
  });

  test('corrupt preference fails closed rather than prompting again', () async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(AppReviewService.stateKey, 'corrupt');
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => true);
    expect(availabilityCalls, 0);
    expect(reviewCalls, 0);
    expect(prefs.getString(AppReviewService.stateKey), 'corrupt');
  });

  test('non-Android platforms do not call native play review', () async {
    android = false;
    final s = service();
    await openTimes(s, 5);
    await s.maybeRequestReview(canPrompt: () => true);
    expect(availabilityCalls, 0);
    expect(await saved(), isNull);
  });
}
