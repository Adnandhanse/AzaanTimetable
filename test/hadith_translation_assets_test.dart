import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const counts = <String, int>{
    'roman_abudawud.json': 5274,
    'roman_bukhari.json': 7276,
    'roman_ibnmajah.json': 4341,
    'roman_malik.json': 1858,
    'roman_muslim.json': 7562,
    'roman_nasai.json': 5740,
    'roman_tirmidhi.json': 3939,
    'urd_ahmed.json': 1374,
    'urd_darimi.json': 3535,
    'urd_malik.json': 1614,
  };
  for (final entry in counts.entries) {
    test('Offline translation asset: ${entry.key}', () async {
      final raw = await rootBundle.loadString('assets/hadith/${entry.key}');
      final data = jsonDecode(raw) as Map<String, dynamic>;
      final rows = (data['hadiths'] as List).cast<Map<String, dynamic>>();
      final metadata = data['metadata'] as Map;
      final sections = metadata['sections'] as Map;
      final translated = rows.where(
        (row) => (row['text'] as String).trim().isNotEmpty,
      );
      expect(translated.length, entry.value);
      final identities = <String>{};
      for (final row in rows) {
        final reference = row['reference'] as Map;
        final chapter = reference['book'].toString();
        expect(sections.containsKey(chapter), isTrue);
        expect(identities.add('$chapter:${row['hadithnumber']}'), isTrue);
        expect(row['arabicText'], isA<String>());
        if (entry.key != 'urd_malik.json') {
          expect((row['arabicText'] as String).trim(), isNotEmpty);
        }
      }
      if (entry.key.startsWith('roman_')) {
        expect(
          translated.every(
            (row) => RegExp(r'[A-Za-z]').hasMatch(row['text'] as String),
          ),
          isTrue,
        );
      } else {
        expect(
          translated.every(
            (row) => RegExp(r'[؀-ۿ]').hasMatch(row['text'] as String),
          ),
          isTrue,
        );
      }
    });
  }
}
