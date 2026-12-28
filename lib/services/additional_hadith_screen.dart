import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../services/hadith_language_assets.dart';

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

enum AdditionalHadithBook {
  malik('malik', 'Muwatta Imam Malik', 'موطأ الإمام مالك', 'Arabic · English'),
  ahmed(
    'ahmed',
    'Musnad Ahmad',
    'مسند أحمد',
    'Arabic · English · Partial edition',
  ),
  darimi('darimi', 'Sunan ad-Darimi', 'سنن الدارمي', 'Arabic only');

  const AdditionalHadithBook(
    this.keyName,
    this.title,
    this.arabicTitle,
    this.languages,
  );

  final String keyName, title, arabicTitle, languages;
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
  int? _chapter;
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
    return language == 'Urdu' || language == 'Hinglish'
        ? compute(_decodeTranslation, text)
        : compute(_decode, text);
  }

  String _translation(Map<String, dynamic> row) {
    if (_language == 'Hinglish') return (row['roman'] as String?) ?? '';
    if (_language == 'Urdu') return (row['urdu'] as String?) ?? '';
    if (_language == 'Arabic') return '';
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
        final chapters = (data['chapters'] as List)
            .cast<Map<String, dynamic>>();
        final q = _query.trim().toLowerCase();
        final rows = (data['hadiths'] as List)
            .cast<Map<String, dynamic>>()
            .where(
              (h) =>
                  (_chapter == null || h['chapterId'] == _chapter) &&
                  (q.isEmpty ||
                      '${h['idInBook']} ${h['arabic']} ${_translation(h)}'
                          .toLowerCase()
                          .contains(q)),
            )
            .toList();
        final languages = [
          'Arabic',
          if (widget.book != AdditionalHadithBook.darimi) 'English',
          if (_hasUrdu) 'Urdu',
          if (_hasHinglish) 'Hinglish',
        ];
        return Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
              child: Wrap(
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
                          _data = _load();
                        });
                      },
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              child: Text(
                _language == 'Urdu' || _language == 'Hinglish'
                    ? 'Separate $_language edition · ${data['translatedCount'] ?? rows.length} translated records. ${widget.book == AdditionalHadithBook.ahmed ? 'Partial edition. ' : ''}Numbering may differ from the Arabic/English edition.'
                    : '${widget.book == AdditionalHadithBook.ahmed ? 'Partial edition. ' : ''}Source edition numbering; authenticity grades are not supplied.',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
            if ((_language == 'Urdu' || _language == 'Hinglish') &&
                data['translationMetadata'] is Map)
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 4,
                ),
                child: Text(
                  '${(data['translationMetadata'] as Map)['translationSource'] ?? 'Bundled translation edition'}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ),
            if (!_hasUrdu || !_hasHinglish)
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 4,
                ),
                child: Text(
                  [
                        if (!_hasUrdu) 'Urdu',
                        if (!_hasHinglish) 'Hinglish',
                      ].join(' and ') +
                      ' edition not bundled yet.',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ),
            if (_language == 'Hinglish' && data['romanMetadata'] is Map)
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 4,
                ),
                child: Text(
                  'Roman Urdu · ${(data['romanMetadata'] as Map)['translationSource']}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: DropdownButton<int>(
                isExpanded: true,
                value: _chapter,
                hint: const Text('All chapters'),
                items: [
                  const DropdownMenuItem<int>(child: Text('All chapters')),
                  for (final c in chapters)
                    DropdownMenuItem<int>(
                      value: c['id'] as int,
                      child: Text(
                        (c['english'] as String? ?? '').trim().isEmpty
                            ? (c['arabic'] as String? ?? 'Chapter ${c['id']}')
                            : c['english'] as String,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: (value) => setState(() => _chapter = value),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
              child: TextField(
                decoration: const InputDecoration(
                  hintText: 'Search text or number',
                  prefixIcon: Icon(Icons.search),
                ),
                onChanged: (value) => setState(() => _query = value),
              ),
            ),
            Expanded(
              child: rows.isEmpty
                  ? const Center(child: Text('No matching narrations'))
                  : ListView.builder(
                      padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
                      itemCount: rows.length,
                      itemBuilder: (context, index) {
                        final row = rows[index];
                        final translation = _translation(row);
                        return Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  '${widget.book.title} • ${row['idInBook']}',
                                  style: Theme.of(
                                    context,
                                  ).textTheme.titleMedium,
                                ),
                                if ((row['arabic'] as String? ?? '')
                                    .trim()
                                    .isNotEmpty) ...[
                                  const SizedBox(height: 12),
                                  SelectableText(
                                    row['arabic'] as String? ?? '',
                                    textDirection: TextDirection.rtl,
                                    style: const TextStyle(
                                      fontSize: 24,
                                      fontFamily: 'Amiri',
                                    ),
                                  ),
                                ],
                                if (_language != 'Arabic') ...[
                                  const SizedBox(height: 12),
                                  if (translation.trim().isNotEmpty)
                                    SelectableText(
                                      translation,
                                      textDirection: _language == 'Urdu'
                                          ? TextDirection.rtl
                                          : TextDirection.ltr,
                                      style: _language == 'Urdu'
                                          ? const TextStyle(
                                              fontSize: 19,
                                              height: 2,
                                              fontFamily: 'NotoNastaliqUrdu',
                                            )
                                          : null,
                                    )
                                  else
                                    Text(
                                      '$_language translation unavailable for this narration.',
                                    ),
                                ],
                                if (_language == 'Urdu' ||
                                    _language == 'Hinglish')
                                  for (final grade
                                      in (row['grades'] as List? ?? []))
                                    if (grade is Map)
                                      Text(
                                        '${grade['grade'] ?? ''} · ${grade['name'] ?? ''}',
                                        style: Theme.of(
                                          context,
                                        ).textTheme.bodySmall,
                                      ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
            ),
          ],
        );
      },
    ),
  );
}
