import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:masjid_alarm_app/screens/hadith_home_screen.dart';
import 'package:masjid_alarm_app/services/hadith_library_grades.dart';
import 'package:masjid_alarm_app/widgets/hadith_library_grade_widgets.dart';

Future<List<Map<String, dynamic>>> _rows(String file) async {
  final json = jsonDecode(await rootBundle.loadString('assets/hadith/$file.json')) as Map;
  return (json['hadiths'] as List).cast<Map<String, dynamic>>();
}

List<Map<String, String>> _grade(String label, [String scholar = 'Source scholar']) => [
  {'grade': label, 'name': scholar},
];

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('classifies only direct supplied source labels', () {
    expect(HadithLibraryGrades.classify(_grade('Sahih')), LibraryHadithGrade.sahih);
    expect(HadithLibraryGrades.classify(_grade('Sahih Lighairihi')), LibraryHadithGrade.sahih);
    expect(HadithLibraryGrades.classify(_grade('Hasan')), LibraryHadithGrade.hasan);
    expect(HadithLibraryGrades.classify(_grade('Daif')), LibraryHadithGrade.daif);
    expect(HadithLibraryGrades.classify(_grade("Da'if")), LibraryHadithGrade.daif);
    expect(HadithLibraryGrades.classify(null), LibraryHadithGrade.ungraded);
    expect(HadithLibraryGrades.classify([]), LibraryHadithGrade.ungraded);
    for (final label in ['Mauquf Sahih', 'Maqtu Daif', 'Mursal Sahih Isnaad',
        'Isnaad Daif', 'Shadh, Sahih', 'Mawdu', 'Hasan Sahih']) {
      expect(HadithLibraryGrades.classify(_grade(label)), LibraryHadithGrade.qualified,
        reason: label);
    }
    expect(HadithLibraryGrades.classify([..._grade('Sahih'), ..._grade('Daif', 'Another scholar')]),
      LibraryHadithGrade.qualified);
  });

  test('exact full Arabic only; duplicate source or target is rejected', () {
    const text = 'هذا نص عربي طويل للمثال فقط لا يمثل حديثا حقيقيا';
    final target = <Map<String, dynamic>>[
      {'idInBook': 99, 'arabic': text},
      {'idInBook': 7, 'arabic': '$text آخر'},
      {'idInBook': 8, 'arabic': '$text مكرر'},
      {'idInBook': 9, 'arabic': '$text مكرر'},
      {'idInBook': 10, 'arabic': '$text مصدر'},
    ];
    final source = <Map<String, dynamic>>[
      {'hadithnumber': 7, 'arabicText': text, 'grades': _grade('Sahih')},
      {'hadithnumber': 8, 'arabicText': '$text مكرر', 'grades': _grade('Daif')},
      {'hadithnumber': 10, 'arabicText': '$text مصدر', 'grades': _grade('Sahih')},
      {'hadithnumber': 11, 'arabicText': '$text مصدر', 'grades': _grade('Daif')},
    ];
    final matched = HadithLibraryGrades.attachExactArabicMatches(
      target: target, source: source, sourceEdition: 'Test source');
    expect(matched, 1);
    expect(target.first['idInBook'], 99);
    expect(target.first['gradeSource']['number'], '7');
    expect(HadithLibraryGrades.classify(target.first['grades']), LibraryHadithGrade.sahih);
    for (final row in target.skip(1)) {
      expect(HadithLibraryGrades.classify(row['grades']), LibraryHadithGrade.ungraded);
    }
  });

  test('actual Malik source grades match original Arabic; other books retain their own grades', () async {
    final malik = await _rows('malik');
    final urdu = await _rows('urd_malik');
    final matched = HadithLibraryGrades.attachExactArabicMatches(
      target: malik, source: urdu, sourceEdition: 'Muwatta Malik · bundled Urdu edition');
    expect(matched, greaterThan(1000));
    final counts = {for (final grade in LibraryHadithGrade.values) grade: 0};
    final sourceByNumber = <String, List<Map<String, dynamic>>>{};
    for (final row in urdu) {
      (sourceByNumber[row['hadithnumber'].toString()] ??= []).add(row);
    }
    for (final row in malik) {
      final grade = HadithLibraryGrades.classify(row['grades']);
      counts[grade] = counts[grade]! + 1;
      if (row['gradeSource'] is Map) {
        final number = row['gradeSource']['number'];
        // No cross-book or number-only matching.
        expect((sourceByNumber[number] ?? []).any((source) =>
          source['hadithnumber'].toString() == number &&
          (source['arabicText'] as String).trim().replaceAll(RegExp(r'\s+'), ' ') ==
            (row['arabic'] as String).trim().replaceAll(RegExp(r'\s+'), ' ')), isTrue);
      }
    }
    expect(counts[LibraryHadithGrade.sahih], greaterThan(0));
    expect(counts[LibraryHadithGrade.daif], greaterThan(0));
    expect(counts[LibraryHadithGrade.hasan], greaterThan(0));
    expect(counts[LibraryHadithGrade.qualified], greaterThan(0));
    expect(counts.values.reduce((a, b) => a + b), malik.length);
    for (final file in ['ahmed', 'darimi', 'urd_ahmed', 'urd_darimi']) {
      final rows = await _rows(file);
      expect(rows, isNotEmpty);
      for (final row in rows) {
        if (HadithLibraryGrades.entries(row['grades']).isEmpty) {
          expect(HadithLibraryGrades.classify(row['grades']), LibraryHadithGrade.ungraded);
        }
      }
    }
  });

  testWidgets('grade filters show separate counts, select real grades', (tester) async {
    LibraryHadithGrade? selection;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(
      child: HadithLibraryGradeFilters(
        counts: const {
          LibraryHadithGrade.sahih: 4, LibraryHadithGrade.hasan: 2,
          LibraryHadithGrade.daif: 1, LibraryHadithGrade.qualified: 3,
          LibraryHadithGrade.ungraded: 2,
        },
        selected: null,
        onChanged: (value) => selection = value,
      ),
    ))));
    expect(find.text('All 12'), findsOneWidget);
    expect(find.text('Sahih 4'), findsOneWidget);
    expect(find.text('Zaeef 1'), findsOneWidget);
    expect(find.text('Not graded 2'), findsOneWidget);
    await tester.tap(find.text('Zaeef 1'));
    expect(selection, LibraryHadithGrade.daif);
    expect(tester.takeException(), isNull);
  });

  testWidgets('every new book has a searchable dedicated cover card', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const MaterialApp(home: HadithHomeScreen()));
    await tester.pump();
    final search = find.byType(TextField).first;
    for (final entry in const {
      'malik': 'library-book-malik',
      'musnad': 'library-book-ahmed',
      'darimi': 'library-book-darimi',
      'tafseer': 'library-book-tafsir-ibn-kathir',
    }.entries) {
      await tester.enterText(search, entry.key);
      await tester.pump();
      expect(find.byKey(ValueKey(entry.value)), findsOneWidget, reason: entry.key);
      expect(tester.takeException(), isNull);
    }
    // A small display must show the new card without a cover-layout overflow.
    await tester.binding.setSurfaceSize(const Size(320, 600));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pump();
    expect(find.byKey(const ValueKey('library-book-tafsir-ibn-kathir')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
