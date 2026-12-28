import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/hadith.dart';
import '../services/hadith_language_assets.dart';

Map<String, dynamic> _decodeEdition(String source) =>
    jsonDecode(source) as Map<String, dynamic>;

/// Reads a locally bundled Roman Urdu source edition. Exact identifiers
/// are retained as strings because some source editions use decimal IDs.
class RomanHadithReader extends StatefulWidget {
  const RomanHadithReader({super.key, required this.book});
  final HadithBook book;

  @override
  State<RomanHadithReader> createState() => _RomanHadithReaderState();
}

class _RomanHadithReaderState extends State<RomanHadithReader> {
  late Future<Map<String, dynamic>> _edition = _load();
  String _query = '';
  String? _chapter;

  Future<Map<String, dynamic>> _load() async {
    final json = await rootBundle.loadString(
      HadithLanguageAssets.romanPath(widget.book.fileKey),
    );
    return compute(_decodeEdition, json);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text('${widget.book.displayName} · Hinglish')),
    body: FutureBuilder<Map<String, dynamic>>(
      future: _edition,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (!snapshot.hasData || snapshot.hasError) {
          return Center(
            child: TextButton(
              onPressed: () => setState(() => _edition = _load()),
              child: const Text(
                'Could not load the Hinglish edition. Try again.',
              ),
            ),
          );
        }
        final data = snapshot.data!;
        final metadata = data['metadata'] as Map;
        final sections = (metadata['sections'] as Map).cast<String, dynamic>();
        final q = _query.trim().toLowerCase();
        final items = (data['hadiths'] as List)
            .cast<Map<String, dynamic>>()
            .where((row) {
              final reference = row['reference'] as Map?;
              return (_chapter == null ||
                      '${reference?['book']}' == _chapter) &&
                  (q.isEmpty ||
                      '${row['hadithnumber']} ${row['text']} ${row['arabicText']}'
                          .toLowerCase()
                          .contains(q));
            })
            .toList();
        return Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
              child: Text(
                'Roman Urdu · ${metadata['translatedCount'] ?? items.length} translated records · ${metadata['translationSource']}\nSeparate source edition; numbering may differ.',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: DropdownButton<String>(
                value: _chapter,
                isExpanded: true,
                hint: const Text('All chapters'),
                items: [
                  const DropdownMenuItem<String>(child: Text('All chapters')),
                  for (final section in sections.entries)
                    DropdownMenuItem<String>(
                      value: section.key,
                      child: Text(
                        '${section.key}. ${section.value}',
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
                  hintText: 'Search Hinglish text or hadith number',
                  prefixIcon: Icon(Icons.search),
                ),
                onChanged: (value) => setState(() => _query = value),
              ),
            ),
            Expanded(
              child: items.isEmpty
                  ? const Center(child: Text('No matching narrations'))
                  : ListView.builder(
                      padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
                      itemCount: items.length,
                      itemBuilder: (context, index) {
                        final row = items[index];
                        final arabic = row['arabicText'] as String? ?? '';
                        final roman = row['text'] as String? ?? '';
                        return Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  'Hadith ${row['hadithnumber']} · Chapter ${(row['reference'] as Map?)?['book']}',
                                  style: Theme.of(
                                    context,
                                  ).textTheme.titleMedium,
                                ),
                                if (arabic.trim().isNotEmpty) ...[
                                  const SizedBox(height: 12),
                                  SelectableText(
                                    arabic,
                                    textDirection: TextDirection.rtl,
                                    style: const TextStyle(
                                      fontSize: 24,
                                      fontFamily: 'Amiri',
                                    ),
                                  ),
                                ],
                                const SizedBox(height: 12),
                                if (roman.trim().isNotEmpty)
                                  SelectableText(
                                    roman,
                                    textDirection: TextDirection.ltr,
                                  )
                                else
                                  const Text(
                                    'Hinglish translation unavailable for this narration.',
                                  ),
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
