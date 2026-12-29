import 'package:flutter/material.dart';

import '../services/hadith_library_grades.dart';

Color _gradeColor(LibraryHadithGrade grade, bool dark) => switch (grade) {
  LibraryHadithGrade.sahih => dark ? const Color(0xFFB8E5C5) : const Color(0xFF276342),
  LibraryHadithGrade.hasan => dark ? const Color(0xFFF1DA9D) : const Color(0xFF76541D),
  LibraryHadithGrade.daif => dark ? const Color(0xFFFFC5AE) : const Color(0xFF93472C),
  LibraryHadithGrade.qualified || LibraryHadithGrade.ungraded =>
    dark ? const Color(0xFFCFD7CF) : const Color(0xFF52625A),
};

/// Counts are calculated from the selected edition, never from book totals
/// advertised elsewhere. Null means all; filters do not modify any record.
class HadithLibraryGradeFilters extends StatelessWidget {
  const HadithLibraryGradeFilters({
    super.key,
    required this.counts,
    required this.selected,
    required this.onChanged,
  });

  final Map<LibraryHadithGrade, int> counts;
  final LibraryHadithGrade? selected;
  final ValueChanged<LibraryHadithGrade?> onChanged;

  @override
  Widget build(BuildContext context) {
    final total = counts.values.fold<int>(0, (sum, value) => sum + value);
    final hasGrades = total > (counts[LibraryHadithGrade.ungraded] ?? 0);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Hadith grading', style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        Wrap(
          spacing: 7,
          runSpacing: 0,
          children: [
            ChoiceChip(
              label: Text('All $total'),
              selected: selected == null,
              onSelected: (_) => onChanged(null),
            ),
            for (final grade in LibraryHadithGrade.values)
              ChoiceChip(
                label: Text('${grade.label} ${counts[grade] ?? 0}'),
                selected: selected == grade,
                onSelected: (counts[grade] ?? 0) == 0
                  ? null
                  : (_) => onChanged(selected == grade ? null : grade),
              ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          hasGrades
            ? 'Source grades only. Other / qualified includes limited or differing assessments.'
            : 'No grading supplied for this edition. This does not mean the narrations are Zaeef.',
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
    );
  }
}

class HadithLibraryGradeDetails extends StatelessWidget {
  const HadithLibraryGradeDetails({
    super.key,
    required this.grades,
    this.source,
  });

  final Object? grades;
  final Object? source;

  @override
  Widget build(BuildContext context) {
    final grade = HadithLibraryGrades.classify(grades);
    final entries = HadithLibraryGrades.entries(grades);
    final dark = Theme.of(context).brightness == Brightness.dark;
    final color = _gradeColor(grade, dark);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
          decoration: BoxDecoration(
            color: color.withOpacity(0.10),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: color.withOpacity(0.30)),
          ),
          child: Text(
            grade.label,
            style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w600),
          ),
        ),
        for (final entry in entries)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              [entry['grade']!, if (entry['name']!.isNotEmpty) entry['name']!].join(' · '),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        if (source is Map)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              'Grade source: ${(source as Map)['edition']} · Hadith ${(source as Map)['number']} (same Arabic text)',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
      ],
    );
  }
}
