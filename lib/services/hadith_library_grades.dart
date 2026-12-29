/// Grading is data, not a judgment made by the app. A chain-only assessment,
/// qualified report (mauquf/maqtu/mursal), contradictory or unfamiliar grades
/// remain "Other / qualified". Missing grades are never treated as weak.
enum LibraryHadithGrade { sahih, hasan, daif, qualified, ungraded }

extension LibraryHadithGradeLabel on LibraryHadithGrade {
  String get label => switch (this) {
    LibraryHadithGrade.sahih => 'Sahih',
    LibraryHadithGrade.hasan => 'Hasan',
    LibraryHadithGrade.daif => 'Zaeef',
    LibraryHadithGrade.qualified => 'Other / qualified',
    LibraryHadithGrade.ungraded => 'Not graded',
  };
}

class HadithLibraryGrades {
  HadithLibraryGrades._();

  /// Keep the original grade and scholar; do not parse the narration or
  /// translation text to guess an assessment.
  static List<Map<String, String>> entries(Object? raw) {
    if (raw is! List) return [];
    return [
      for (final entry in raw)
        if (entry is Map &&
            entry['grade'] is String &&
            (entry['grade'] as String).trim().isNotEmpty &&
            (entry['grade'] as String).trim() != '-')
          {
            'grade': (entry['grade'] as String).trim(),
            'name': (entry['name'] ?? '').toString().trim(),
          },
    ];
  }

  static LibraryHadithGrade _label(String text) {
    final grade = text
        .toLowerCase()
        .replaceAll(RegExp(r"['’‘]"), '')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
    // Whitelist only unambiguous full-report labels. E.g. "Mauquf Sahih",
    // "Isnaad Daif" and "Shadh, Sahih" must stay qualified.
    if (const {'sahih', 'sahih lighairihi', 'sahih lidhatihi', 'صحيح'}.contains(grade)) {
      return LibraryHadithGrade.sahih;
    }
    if (const {'hasan', 'hasan lighairihi', 'hasan lidhatihi', 'حسن'}.contains(grade)) {
      return LibraryHadithGrade.hasan;
    }
    if (const {'daif', 'daeef', 'dhaif', 'zaeef', 'zaif', 'weak', 'very weak',
      'daif jiddan', 'dhaif jiddan', 'ضعيف', 'ضعیف'}.contains(grade)) {
      return LibraryHadithGrade.daif;
    }
    return LibraryHadithGrade.qualified;
  }

  static LibraryHadithGrade classify(Object? raw) {
    final grades = entries(raw);
    if (grades.isEmpty) return LibraryHadithGrade.ungraded;
    final groups = grades.map((entry) => _label(entry['grade']!)).toSet();
    return groups.length == 1 ? groups.single : LibraryHadithGrade.qualified;
  }

  static String _exactArabic(Object? text) =>
      text is String ? text.trim().replaceAll(RegExp(r'\s+'), ' ') : '';

  /// Called ONLY for Muwatta Malik's own bundled source editions. Require
  /// the entire Arabic narration to be identical (except whitespace), long
  /// enough, and uniquely identifiable in both editions. Never match only
  /// by hadith number, translate a grade, or inherit across books.
  ///
  /// Retain the original target number and record the grade source's number.
  static int attachExactArabicMatches({
    required List<Map<String, dynamic>> target,
    required List<Map<String, dynamic>> source,
    required String sourceEdition,
    String targetArabicKey = 'arabic',
    String sourceArabicKey = 'arabicText',
  }) {
    final lookup = <String, List<Map<String, dynamic>>>{};
    final targetCounts = <String, int>{};
    for (final row in source) {
      final text = _exactArabic(row[sourceArabicKey]);
      if (text.length < 30) continue;
      (lookup[text] ??= []).add(row);
    }
    for (final row in target) {
      final text = _exactArabic(row[targetArabicKey]);
      if (text.length < 30) continue;
      targetCounts[text] = (targetCounts[text] ?? 0) + 1;
    }
    var matched = 0;
    for (final row in target) {
      if (entries(row['grades']).isNotEmpty) continue;
      final text = _exactArabic(row[targetArabicKey]);
      if (text.length < 30 || targetCounts[text] != 1) continue;
      final matches = lookup[text];
      if (matches == null || matches.length != 1) continue;
      final match = matches.single;
      final gradeEntries = entries(match['grades']);
      if (gradeEntries.isEmpty) continue;
      row['grades'] = gradeEntries;
      row['gradeSource'] = {
        'edition': sourceEdition,
        'number': match['hadithnumber']?.toString() ?? '',
      };
      matched++;
    }
    return matched;
  }
}
