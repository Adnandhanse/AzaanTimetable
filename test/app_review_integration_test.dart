import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:masjid_alarm_app/main.dart' as app;
import 'package:masjid_alarm_app/screens/home_screen.dart';
import 'package:masjid_alarm_app/screens/settings_screen.dart';

void main() {
  // Compiles the actual application entry point and the existing screens
  // into the Flutter test runner. No Firebase initialization or alarm changes.
  test('review wiring compiles with the current app entry and design', () {
    expect(const app.MasjidAlarmApp(), isA<Widget>());
    expect(const HomeScreen(), isA<Widget>());
    expect(const SettingsScreen(), isA<Widget>());
  });
}
