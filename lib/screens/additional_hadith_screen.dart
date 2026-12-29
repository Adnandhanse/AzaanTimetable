import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../services/hadith_language_assets.dart';
import '../services/hadith_library_grades.dart';
import '../widgets/hadith_library_grade_widgets.dart';

Map<String, dynamic> _decode(String source) =>
    jsonDecode(source) as Map<String, dynamic>;

/// Separate offline translation editions. Preserve their source identifiers.
Map<String, dynamic> _decodeTranslation(String source) {
  final data = _decode(source);
  // Keep compatibility with the older additional-book Roman import format.
  if (data['chapters'] is List) return data;
  final metadata = data['metadata'] as Map;
  final sections = metadata['sections'] as Map;
  final rows = (data['hadiths'] as List).cast<Map<String, dynamic>>();
  return {
    'translationMetadata': metadata,
    'chapters': [
      for (final entry in sections.entries)
        if (int.tryParse(entry.key.toString()) != null)
          {
            'id': int.parse(entry.key.toString()),
            'english': entry.value,
            'arabic': '',
          },
    ],
    'hadiths': [
      for (final row in rows)
        {
          'idInBook': row['hadithnumber'],
          'chapterId': int.tryParse('${(row['reference'] as Map?)?['book']}'),
          'arabic': row['arabicText'] ?? '',
          'urdu': row['text'] ?? '',
          'roman': row['text'] ?? '',
          'grades': row['grades'] ?? [],
        },
    ],
    'translatedCount': rows
        .where((row) => (row['text'] as String? ?? '').trim().isNotEmpty)
        .length,
    'recordCount': rows.length,
  };
}

/// Decode on an isolate. The auxiliary graded edition is optional; it must
/// never make a valid book unavailable if its file cannot be read.
Map<String, dynamic> _decodeWithGrades(Map<String, String> input) {
  final data = input['translation'] == 'yes'
      ? _decodeTranslation(input['data']!)
      : _decode(input['data']!);
  final gradeJson = input['gradeSource'];
  if (gradeJson != null) {
    try {
      final source = _decode(gradeJson);
      HadithLibraryGrades.attachExactArabicMatches(
        target: (data['hadiths'] as List).cast<Map<String, dynamic>>(),
        source: (source['hadiths'] as List).cast<Map<String, dynamic>>(),
        sourceEdition: 'Muwatta Malik · bundled Urdu edition',
      );
    } catch (_) {
      // Leave unmatched records ungraded, rather than guessing.
    }
  }
  return data;
}

enum AdditionalHadithBook {
  malik('malik', 'Muwatta Imam Malik', 'موطأ الإمام مالك', 'Arabic · English'),
  ahmed(
    'ahmed',
    'Musnad Ahmad',
    'مسند أحمد',
    'Arabic · English · Partial edition',
  ),
  darimi('darimi', 'Sunan ad-Darimi', 'سنن الدارمي', 'Arabic');

  const AdditionalHadithBook(
    this.keyName,
    this.title,
    this.arabicTitle,
    this.languages,
  );

  final String keyName, title, arabicTitle, languages;
  String get searchAliases => switch (this) {
    AdditionalHadithBook.malik => 'muwatta malik muatta imam malik',
    AdditionalHadithBook.ahmed => 'musnad imam ahmad musnad ahmed',
    AdditionalHadithBook.darimi => 'al-darimi sunan darimi',
  };
  String get assetPath => 'assets/hadith/$keyName.json';
  String get romanPath => HadithLanguageAssets.romanPath(keyName);
  String get urduPath => HadithLanguageAssets.urduPath(keyName);
}

class AdditionalHadithScreen extends StatelessWidget {
  const AdditionalHadithScreen({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Additional Hadith')),
    body: FutureBuilder<Set<String>>(
      future: HadithLanguageAssets.available(),
      builder: (context, snapshot) {
        final assets = snapshot.data ?? const <String>{};
        return ListView(
          children: [
            for (final book in AdditionalHadithBook.values)
              ListTile(
                title: Text(book.title),
                subtitle: Text(
                  [
                    book.languages,
                    if (assets.contains(book.urduPath)) 'Urdu',
                    if (assets.contains(book.romanPath)) 'Hinglish',
                  ].join(' · '),
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => AdditionalHadithReader(book: book),
                  ),
                ),
              ),
          ],
        );
      },
    ),
  );
}

class AdditionalHadithReader extends StatefulWidget {
  const AdditionalHadithReader({
    super.key,
    required this.book,
    this.preferHinglish = false,
    this.preferUrdu = false,
    this.preferArabic = false,
  });
  final AdditionalHadithBook book;
  final bool preferHinglish;
  final bool preferUrdu;
  final bool preferArabic;

  @override
  State<AdditionalHadithReader> createState() => _ReaderState();
}

class _ReaderState extends State<AdditionalHadithReader> {
  late Future<Map<String, dynamic>> _data;
  String _query = '';
  final _queryController = TextEditingController();
  int? _chapter;
  LibraryHadithGrade? _grade;
  bool _hasHinglish = false;
  bool _hasUrdu = false;
  bool _initialLanguagePending = true;
  late String _language;

  @override
  void initState() {
    super.initState();
    _language =
        widget.preferArabic || widget.book == AdditionalHadithBook.darimi
        ? 'Arabic'
        : 'English';
    _data = _initialize();
  }

  @override
  void dispose() {
    _queryController.dispose();
    super.dispose();
  }

  Future<Map<String, dynamic>> _initialize() async {
    try {
      final assets = await HadithLanguageAssets.available();
      if (mounted) {
        setState(() {
          _hasHinglish = assets.contains(widget.book.romanPath);
          _hasUrdu = assets.contains(widget.book.urduPath);
          if (_hasHinglish && widget.preferHinglish) {
            _language = 'Hinglish';
          } else if (_hasUrdu && widget.preferUrdu) {
            _language = 'Urdu';
          }
          _initialLanguagePending = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _initialLanguagePending = false);
    }
    return _load();
  }

  Future<Map<String, dynamic>> _load() async {
    final language = _language;
    final path = switch (language) {
      'Hinglish' => widget.book.romanPath,
      'Urdu' => widget.book.urduPath,
      _ => widget.book.assetPath,
    };
    final text = await rootBundle.loadString(path);
    String? gradeSource;
    // Only the same book has the supplied scholar's assessment. Never join
    // arbitrary editions on a shared number. The isolate validates the
    // full Arabic text and uniqueness before attaching a source grade.
    if (widget.book == AdditionalHadithBook.malik &&
        language != 'Urdu' && _hasUrdu) {
      try {
        gradeSource = await rootBundle.loadString(widget.book.urduPath);
      } catch (_) {
        // This edition still opens with its own original grading data.
      }
    }
    return compute(_decodeWithGrades, {
      'data': text,
      'translation': language == 'Urdu' || language == 'Hinglish' ? 'yes' : 'no',
      if (gradeSource != null) 'gradeSource': gradeSource,
    });
  }

  String _translation(Map<String, dynamic> row) {
    if (_language == 'Hinglish') return (row['roman'] as String?) ?? '';
    if (_language == 'Urdu') return (row['urdu'] as String?) ?? '';
    if (_language == 'Arabic') return '';
    if (row['english'] is String) return row['english'] as String;
    final english = row['english'] as Map?;
    return [
      english?['narrator'],
      english?['text'],
    ].whereType<String>().where((s) => s.trim().isNotEmpty).join('\n');
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.book.title)),
    body: FutureBuilder<Map<String, dynamic>>(
      future: _data,
      builder: (context, snapshot) {
        if (_initialLanguagePending ||
            snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError || !snapshot.hasData) {
          return Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('Unable to load this edition'),
                TextButton(
                  onPressed: () => setState(() => _data = _load()),
                  child: const Text('Try again'),
                ),
              ],
            ),
          );
        }

        final data = snapshot.data!;
        final rawChapters = (data['chapters'] as List).cast<Map<String, dynamic>>();
        final chapters = <int, Map<String, dynamic>>{
          for (final c in rawChapters)
            if (int.tryParse('${c['id']}') != null)
              int.parse('${c['id']}'): c,
        };
        final q = _query.trim().toLowerCase();
        // Do not count/render empty placeholders; counts reflect the text
        // available in the currently selected edition.
        final allRows = (data['hadiths'] as List)
            .cast<Map<String, dynamic>>()
            .where((h) =>
                (h['arabic'] as String? ?? '').trim().isNotEmpty ||
                _translation(h).trim().isNotEmpty)
            .toList();
        final counts = {for (final g in LibraryHadithGrade.values) g: 0};
        final rows = <Map<String, dynamic>>[];
        for (final h in allRows) {
          final grade = HadithLibraryGrades.classify(h['grades']);
          counts[grade] = counts[grade]! + 1;
          if ((_grade == null || grade == _grade) &&
              (_chapter == null || int.tryParse('${h['chapterId']}') == _chapter) &&
              (q.isEmpty ||
                '${h['idInBook']} ${h['arabic']} ${_translation(h)}'
                  .toLowerCase().contains(q))) {
            rows.add(h);
          }
        }
        final languages = [
          'Arabic',
          if (widget.book != AdditionalHadithBook.darimi) 'English',
          if (_hasUrdu) 'Urdu',
          if (_hasHinglish) 'Hinglish',
        ];
        final header = Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                spacing: 8,
                children: [
                  for (final language in languages)
                    ChoiceChip(
                      label: Text(language),
                      selected: _language == language,
                      onSelected: (_) {
                        if (language == _language) return;
                        setState(() {
                          _initialLanguagePending = false;
                          _language = language;
                          _chapter = null;
                          _grade = null;
                          _query = '';
                          _queryController.clear();
                          _data = _load();
                        });
                      },
                    ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                [
                  if (widget.book == AdditionalHadithBook.ahmed) 'Partial edition',
                  '${allRows.length} readable records',
                  if (_language == 'Urdu' || _language == 'Hinglish')
                    'Separate source edition; numbering may differ',
                ].join(' · '),
                style: Theme.of(context).textTheme.bodySmall,
              ),
              if ((_language == 'Urdu' || _language == 'Hinglish') &&
                  data['translationMetadata'] is Map)
                Text(
                  '${(data['translationMetadata'] as Map)['translationSource'] ?? 'Bundled translation edition'}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              if (!_hasUrdu || !_hasHinglish)
                Text(
                  '${[if (!_hasUrdu) 'Urdu', if (!_hasHinglish) 'Hinglish'].join(' and ')} edition not bundled yet.',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              const SizedBox(height: 12),
              HadithLibraryGradeFilters(
                counts: counts,
                selected: _grade,
                onChanged: (grade) => setState(() => _grade = grade),
              ),
              if (widget.book == AdditionalHadithBook.malik &&
                  _hasUrdu && _language == 'Hinglish' &&
                  (counts[LibraryHadithGrade.ungraded] ?? 0) == allRows.length)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(
                    'For the available Muwatta source gradings, choose the Urdu edition.',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
              const SizedBox(height: 8),
              DropdownButton<int>(
                isExpanded: true,
                value: chapters.containsKey(_chapter) ? _chapter : null,
                hint: const Text('All chapters'),
                items: [
                  const DropdownMenuItem<int>(child: Text('All chapters')),
                  for (final c in chapters.entries)
                    DropdownMenuItem<int>(
                      value: c.key,
                      child: Text(
                        (c.value['english'] as String? ?? '').trim().isNotEmpty
                          ? c.value['english'] as String
                          : (c.value['arabic'] as String? ?? '').trim().isNotEmpty
                            ? c.value['arabic'] as String
                            : 'Chapter ${c.key}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: (value) => setState(() => _chapter = value),
              ),
              TextField(
                controller: _queryController,
                decoration: const InputDecoration(
                  hintText: 'Search text or number',
                  prefixIcon: Icon(Icons.search),
                ),
                onChanged: (value) => setState(() => _query = value),
              ),
              const SizedBox(height: 8),
              Text('${rows.length} matching narrations',
                style: Theme.of(context).textTheme.bodySmall),
            ],
          ),
        );

        // Header and cards scroll together so language, grading and chapter
        // controls never overflow a short screen or a large text setting.
        return ListView.builder(
          padding: const EdgeInsets.fromLTRB(8, 0, 8, 16),
          itemCount: rows.length + (rows.isEmpty ? 2 : 1),
          itemBuilder: (context, index) {
            if (index == 0) return header;
            if (rows.isEmpty) {
              return const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: Text('No matching narrations')),
              );
            }
            final row = rows[index - 1];
            final translation = _translation(row);
            final arabic = row['arabic'] as String? ?? '';
            return Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '${widget.book.title} • ${row['idInBook']}',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    HadithLibraryGradeDetails(
                      grades: row['grades'],
                      source: row['gradeSource'],
                    ),
                    if (arabic.trim().isNotEmpty) ...[
                      const SizedBox(height: 12),
                      SelectableText(
                        arabic,
                        textDirection: TextDirection.rtl,
                        style: const TextStyle(fontSize: 24, fontFamily: 'Amiri'),
                      ),
                    ],
                    if (_language != 'Arabic') ...[
                      const SizedBox(height: 12),
                      if (translation.trim().isNotEmpty)
                        SelectableText(
                          translation,
                          textDirection: _language == 'Urdu'
                            ? TextDirection.rtl : TextDirection.ltr,
                          style: _language == 'Urdu'
                            ? const TextStyle(fontSize: 19, height: 2, fontFamily: 'NotoNastaliqUrdu')
                            : null,
                        )
                      else
                        Text('$_language translation unavailable for this narration.'),
                    ],
                  ],
                ),
              ),
            );
          },
        );
      },
    ),
  );
}
