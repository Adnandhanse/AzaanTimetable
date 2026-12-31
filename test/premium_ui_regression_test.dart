import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:masjid_alarm_app/services/app_language.dart';
import 'package:masjid_alarm_app/services/ask_roman_text.dart';
import 'package:masjid_alarm_app/models/masjid.dart';
import 'package:masjid_alarm_app/models/prophet_story.dart';
import 'package:masjid_alarm_app/screens/ask_islam_connect_screen.dart';
import 'package:masjid_alarm_app/theme/app_theme.dart';
import 'package:masjid_alarm_app/theme/app_theme_controller.dart';
import 'package:masjid_alarm_app/widgets/timing_review_status.dart';
import 'package:masjid_alarm_app/widgets/prophet_places_map.dart';
import 'package:masjid_alarm_app/widgets/mushaf_view.dart';
import 'package:masjid_alarm_app/models/quran.dart';
import 'package:masjid_alarm_app/data/sajdah_verses.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
            const MethodChannel('flutter_tts'), (_) async => 1);
    await AppLanguageController.instance.setLanguage(AppLanguage.english);
    await AppThemeController.instance.setTheme('green_light');
  });
  test('Hindi voice is Roman by default; English and explicit scripts survive',
      () {
    expect(askVoiceTranscript('फज्र में कितनी रकात है', 'auto'),
        'fajr mein kitni rakat hai');
    expect(askVoiceTranscript('How many rakats are in Fajr?', 'auto'),
        'How many rakats are in Fajr?');
    expect(askVoiceTranscript('फज्र में कितनी रकात है', 'hi'),
        'फज्र में कितनी रकात है');
    expect(askReplyLanguage('फज्र में कितनी रकात है', 'auto'), 'roman');
    expect(askReplyLanguage('How many rakats are in Fajr?', 'auto'), 'auto');
    expect(askReplyLanguage('How many rakats are in Fajr?', 'ur'), 'ur');
  });
  test('Every palette has honest brightness and readable secondary text',
      () async {
    for (final id in [
      'green_light',
      'green_dark',
      'black_gold',
      'blue',
      'amber',
      'purple'
    ]) {
      await AppThemeController.instance.setTheme(id);
      final theme = AppTheme.light();
      expect(
          theme.brightness,
          ['green_dark', 'black_gold'].contains(id)
              ? Brightness.dark
              : Brightness.light);
      for (final background in [AppColors.ivory, AppColors.white]) {
        final a = AppColors.textMid.computeLuminance(),
            b = background.computeLuminance();
        expect(((a > b ? a : b) + .05) / ((a > b ? b : a) + .05),
            greaterThanOrEqualTo(4.5),
            reason: id);
      }
      expect(theme.textTheme.bodyMedium!.fontSize, 12);
    }
  });
  test(
      'All referenced story scenes decode and every chapter has an English title',
      () async {
    final data = jsonDecode(
            await rootBundle.loadString('assets/prophet_stories/stories.json'))
        as Map;
    final scenes = <String>{};
    for (final b in data['books'] as List) {
      for (final p in b['pages'] as List) {
        expect((p['titleEnglish'] as String).trim(), isNotEmpty);
        scenes.add(p['scene'] as String);
      }
    }
    for (final scene in scenes) {
      final data =
          await rootBundle.load('assets/prophet_stories/scenes/$scene.webp');
      final codec = await ui.instantiateImageCodec(data.buffer.asUint8List(),
          targetWidth: 64);
      final frame = await codec.getNextFrame();
      expect(frame.image.width, greaterThan(0));
      frame.image.dispose();
      codec.dispose();
    }
  });
  testWidgets('English AI chrome is compact and legible in both themes',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    for (final id in ['green_light', 'black_gold']) {
      await AppThemeController.instance.setTheme(id);
      final key = GlobalKey();
      await tester.pumpWidget(MaterialApp(
          theme: AppTheme.light(),
          home:
              RepaintBoundary(key: key, child: const AskIslamConnectScreen())));
      await tester.pumpAndSettle();
      expect(find.text('A little clarity, every day.'), findsOneWidget);
      expect(find.text('Apna sawal poochhein'), findsNothing);
      expect(find.text('Ask a question…'), findsOneWidget);
      expect(tester.takeException(), isNull);
      final out = Platform.environment['POLISH_PREVIEW_DIR'];
      if (out != null) {
        final boundary =
            key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
        final image = await boundary.toImage(pixelRatio: 2);
        final png = await image.toByteData(format: ui.ImageByteFormat.png);
        await Directory(out).create(recursive: true);
        await File('$out/ai_$id.png').writeAsBytes(png!.buffer.asUint8List());
        image.dispose();
      }
    }
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets(
      'Unknown confirmation date stays honest without an ugly placeholder',
      (tester) async {
    final m = Masjid(
        id: 'm',
        name: 'Test',
        city: 'City',
        address: 'Street',
        latitude: 0,
        longitude: 0,
        verificationStatus: 'Verified',
        prayerTimes: PrayerTimes(
            fajr: '05:00',
            dhuhr: '12:00',
            asr: '16:00',
            maghrib: '18:00',
            isha: '20:00',
            juma: '13:00'));
    await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(body: TimingReviewStatus(masjid: m))));
    expect(find.textContaining('Date available'), findsNothing);
    expect(find.textContaining('Confirmed:'), findsNothing);
    expect(find.byType(Text), findsNothing);
    m.timesUpdatedAt = DateTime(2026, 10, 27, 9, 30);
    await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(body: TimingReviewStatus(masjid: m))));
    expect(find.text('Last saved: 27 Oct 2026, 09:30'), findsOneWidget);
  });
  testWidgets('Geographic map opens its cited stories without layout overflow',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final j = jsonDecode(
            File('assets/prophet_stories/stories.json').readAsStringSync())
        as Map;
    final stories = (j['books'] as List)
        .map((b) => ProphetStory.fromJson(Map<String, dynamic>.from(b as Map)))
        .toList();
    final key = GlobalKey();
    ProphetStory? opened;
    await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(
            body: SingleChildScrollView(
                child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: RepaintBoundary(
                        key: key,
                        child: ProphetPlacesMap(
                            stories: stories, onOpen: (story) => opened = story)))))));
    await tester.pumpAndSettle(const Duration(milliseconds: 100),
        EnginePhase.sendSemanticsUpdate, const Duration(seconds: 10));
    expect(tester.takeException(), isNull);
    final out = Platform.environment['POLISH_PREVIEW_DIR'];
    if (out != null) {
      final image = await (key.currentContext!.findRenderObject()!
              as RenderRepaintBoundary)
          .toImage(pixelRatio: 2);
      final png = await image.toByteData(format: ui.ImageByteFormat.png);
      await File('$out/story_map.png').writeAsBytes(png!.buffer.asUint8List());
      image.dispose();
    }
    await tester.tap(find.text('Misr'));
    await tester.pumpAndSettle(const Duration(milliseconds: 100),
        EnginePhase.sendSemanticsUpdate, const Duration(seconds: 10));
    expect(find.text('Musa Alaihis Salam'), findsOneWidget);
    expect(find.textContaining('Quran 12:21'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.tap(find.text('Musa Alaihis Salam'));
    await tester.pumpAndSettle(const Duration(milliseconds: 100),
        EnginePhase.sendSemanticsUpdate, const Duration(seconds: 10));
    expect(opened?.id, 'musa');
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets('Mushaf preserves the complete source and both ayah-end markers',
      (tester) async {
    // Use the exact checked-in corpus. AssetBundle.loadString on a large
    // JSON asset may spawn an isolate inside the widget test's fake-async
    // zone; awaiting it there can hang until the test runner times out.
    final data = jsonDecode(
        File('assets/quran/quran_en.json').readAsStringSync()) as List;

    // Widget tests otherwise use Ahem. Load the three actual bundled font
    // faces in the real asynchronous zone, without an asset-channel await.
    final fontsLoaded = await tester.runAsync(() async {
      for (final font in [
        ('MushafUthmani', 'assets/fonts/UthmanicHafs.otf'),
        (AppFonts.quran, 'assets/fonts/pdms-saleem-quranfont.ttf'),
        (AppFonts.arabic, 'assets/fonts/Amiri-Regular.ttf'),
      ]) {
        await ui.loadFontFromList(
          File(font.$2).readAsBytesSync(),
          fontFamily: font.$1,
        ).timeout(const Duration(seconds: 15));
      }
      return true;
    });
    expect(tester.takeException(), isNull, reason: 'Loading real Quran fonts');
    expect(fontsLoaded, isTrue, reason: 'All bundled font faces must load');
    final alaq = Surah.fromJson(Map<String, dynamic>.from(
        data.firstWhere((s) => s['id'] == 96) as Map));
    final baqarah = Surah.fromJson(Map<String, dynamic>.from(
        data.firstWhere((s) => s['id'] == 2) as Map));
    final sad = Surah.fromJson(Map<String, dynamic>.from(
        data.firstWhere((s) => s['id'] == 38) as Map));
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    String normalized(String s) => s
        .replaceAll(RegExp(r'﴿[٠-٩]+﴾'), ' ')
        .replaceAll(RegExp(r'[\s\u00a0]+'), ' ')
        .trim();

    for (final (width, height, theme, surah, verses) in [
      (390.0, 780.0, 'green_light', alaq, alaq.verses),
      (320.0, 640.0, 'black_gold', baqarah, baqarah.verses.take(13).toList()),
      (390.0, 780.0, 'green_light', sad, sad.verses.where((v) => v.number == 24).toList()),
    ]) {
      tester.view.physicalSize = Size(width, height);
      await AppThemeController.instance.setTheme(theme);
      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(body: MushafView(
          key: ValueKey(surah.number),
          verses: verses,
          fontSize: 26,
          surahForIndex: (_) => surah.number,
          surahNameForIndex: (_) => surah.arabicName,
          sajdahIndices: {
            for (var i = 0; i < verses.length; i++)
              if (SajdahVerses.isSajdah(surah.number, verses[i].number)) i,
          },
        )),
      ));
      await tester.pumpAndSettle(const Duration(milliseconds: 100),
          EnginePhase.sendSemanticsUpdate, const Duration(seconds: 10));
      expect(tester.takeException(), isNull, reason: 'Surah ${surah.number}: first layout');
      final pv = tester.widget<PageView>(find.byType(PageView));
      final count = pv.childrenDelegate.estimatedChildCount!;
      expect(count, greaterThan(0), reason: 'Surah ${surah.number}: page count');
      final rows = <int, String>{};
      var bothMarkers = false;
      var disputedMarker = false;
      var fallbackWord = false;
      for (var page = 0; page < count; page++) {
        pv.controller!.jumpToPage(page);
        await tester.pumpAndSettle(const Duration(milliseconds: 100),
            EnginePhase.sendSemanticsUpdate, const Duration(seconds: 10));
        final widgets = tester.widgetList<RichText>(find.descendant(
          of: find.byKey(ValueKey('mushaf-page-$page')),
          matching: find.byWidgetPredicate((w) =>
            w is RichText && (w.key?.toString().contains('mushaf-row-') ?? false)),
        ));
        final visible = widgets.toList();
        final context = 'Surah ${surah.number}, page ${page + 1}/$count';
        final outerFinder = find.byKey(ValueKey('mushaf-outer-frame-$page'));
        final innerFinder = find.byKey(ValueKey('mushaf-inner-frame-$page'));
        expect(outerFinder, findsOneWidget, reason: context);
        expect(innerFinder, findsOneWidget, reason: context);
        final outer = tester.widget<Container>(outerFinder);
        final rule = (outer.foregroundDecoration as BoxDecoration).border as Border;
        for (final side in [rule.top, rule.bottom, rule.left, rule.right]) {
          expect(side.width, greaterThanOrEqualTo(1.5), reason: context);
          expect(side.style, BorderStyle.solid, reason: context);
        }
        final outerRect = tester.getRect(outerFinder);
        expect(outerRect.width, closeTo(width - 14, 1), reason: context);
        expect(outerRect.left, greaterThanOrEqualTo(0), reason: context);
        expect(outerRect.right, lessThanOrEqualTo(width + 1), reason: context);
        expect(outerRect.bottom, lessThanOrEqualTo(height + 1), reason: context);
        expect(visible.isNotEmpty, isTrue, reason: context);
        expect(visible.length, lessThanOrEqualTo(15), reason: context);
        if (page < count - 1) expect(visible.length, 15, reason: context);
        for (final row in visible) {
          final key = (row.key as ValueKey<String>).value;
          rows[int.parse(key.substring('mushaf-row-'.length))] =
              row.text.toPlainText();
          row.text.visitChildren((span) {
            if (span.style?.fontFamily == AppFonts.quran &&
                RegExp(r'[ۣ۪ۭ۟۫]').hasMatch(span.toPlainText())) {
              fallbackWord = true;
            }
            return true;
          });
        }
        bothMarkers |= find.byTooltip('End of Ruku 1; Sajdah of recitation')
            .evaluate().isNotEmpty;
        disputedMarker |= find.byWidgetPredicate((w) =>
            w is Tooltip && (w.message?.contains('Hanafi: sajdah') ?? false))
            .evaluate().isNotEmpty;
        expect(tester.takeException(), isNull, reason: context);
      }
      final keys = rows.keys.toList()..sort();
      final rendered = keys.map((k) => rows[k]!).join(' ');
      expect(normalized(rendered),
          normalized(verses.map((v) => v.arabicText).join(' ')),
          reason: 'Surah ${surah.number}: source text in reading order');
      final ayahNumbers = RegExp(r'﴿([٠-٩]+)﴾')
          .allMatches(rendered)
          .map((m) => m.group(1)!.codeUnits.fold<int>(
              0, (number, digit) => number * 10 + digit - 0x0660))
          .toList();
      expect(ayahNumbers, verses.map((v) => v.number).toList(),
          reason: 'Surah ${surah.number}: exact ayah numbers in reading order');
      if (surah.number == 96) expect(bothMarkers, isTrue);
      if (surah.number == 2) expect(fallbackWord, isTrue);
      if (surah.number == 38) expect(disputedMarker, isTrue);
    }
    await tester.pumpWidget(const SizedBox.shrink());
  }, timeout: const Timeout(Duration(minutes: 2)));

}
