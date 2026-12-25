import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:masjid_alarm_app/widgets/rate_us_tile.dart';

void main() {
  testWidgets('permanent rating option opens store without custom dialog', (
    tester,
  ) async {
    var calls = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RateUsTile(
            openStore: () async {
              calls++;
              return true;
            },
          ),
        ),
      ),
    );
    final entry = find.text('Rate Us on Google Play');
    expect(entry, findsOneWidget);
    await tester.tap(entry);
    await tester.pumpAndSettle();
    expect(calls, 1);
    expect(entry, findsOneWidget);
    expect(find.byType(Dialog), findsNothing);
    await tester.tap(entry);
    await tester.pumpAndSettle();
    expect(calls, 2);
  });

  testWidgets('failed store open shows nonfatal feedback and permits retry', (
    tester,
  ) async {
    var calls = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RateUsTile(
            openStore: () async {
              calls++;
              throw StateError('Play Store unavailable');
            },
          ),
        ),
      ),
    );
    final entry = find.text('Rate Us on Google Play');
    await tester.tap(entry);
    await tester.pumpAndSettle();
    expect(calls, 1);
    expect(
      find.text('Could not open Google Play. Please try again.'),
      findsOneWidget,
    );
    expect(entry, findsOneWidget);
    expect(find.byType(Dialog), findsNothing);
    await tester.tap(entry);
    await tester.pumpAndSettle();
    expect(calls, 2);
  });

  testWidgets('rapid repeat taps do not open duplicate store intents', (
    tester,
  ) async {
    final completion = Completer<bool>();
    var calls = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RateUsTile(
            openStore: () {
              calls++;
              return completion.future;
            },
          ),
        ),
      ),
    );
    final entry = find.text('Rate Us on Google Play');
    await tester.tap(entry);
    await tester.pump();
    await tester.tap(entry);
    await tester.pump();
    expect(calls, 1);
    completion.complete(true);
    await tester.pumpAndSettle();
    expect(entry, findsOneWidget);
  });
}
