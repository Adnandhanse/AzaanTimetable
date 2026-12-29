import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter/foundation.dart';

List<dynamic> _decodeTafsir(String text) => jsonDecode(text) as List<dynamic>;

class TafsirIbnKathirScreen extends StatefulWidget {
  const TafsirIbnKathirScreen({super.key, this.initialLanguage = 'Urdu'});
  final String initialLanguage;
  @override
  State<TafsirIbnKathirScreen> createState() => _TafsirIbnKathirScreenState();
}

class _TafsirIbnKathirScreenState extends State<TafsirIbnKathirScreen> {
  late final Future<List<dynamic>> surahs = rootBundle
      .loadString('assets/quran/quran_en.json').then((s) => compute(_decodeTafsir, s));
  String query = '';
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Tafseer Ibn Kathir')),
    body: Column(children: [
      Padding(padding: const EdgeInsets.all(12), child: TextField(
        decoration: const InputDecoration(labelText: 'Search Surah name or number'),
        onChanged: (s) => setState(() => query = s.trim().toLowerCase()))),
      Expanded(child: FutureBuilder<List<dynamic>>(future: surahs, builder: (context, snapshot) {
        if (snapshot.hasError) return const Center(child: Text('Unable to load Surahs'));
        if (!snapshot.hasData) return const Center(child: CircularProgressIndicator());
        final rows = snapshot.data!.where((s) => '${s['id']} ${s['name']} ${s['transliteration']}'.toLowerCase().contains(query)).toList();
        return ListView.builder(itemCount: rows.length, itemBuilder: (context, i) {
          final s = rows[i];
          return ListTile(title: Text('${s['id']}. ${s['transliteration']}'), subtitle: Text('${s['name']}'), trailing: const Icon(Icons.chevron_right), onTap: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => _TafsirReader(number: s['id'] as int, title: '${s['transliteration']}', initialLanguage: widget.initialLanguage))));
        });
      }))]));
}

class _TafsirReader extends StatefulWidget {
  final int number;
  final String title;
  final String initialLanguage;
  const _TafsirReader({required this.number, required this.title, required this.initialLanguage});
  @override
  State<_TafsirReader> createState() => _TafsirReaderState();
}
class _TafsirReaderState extends State<_TafsirReader> {
  static const editions = {'English':'en-tafisr-ibn-kathir','Urdu':'tafseer-ibn-e-kaseer-urdu','Arabic':'ar-tafsir-ibn-kathir'};
  late String language = editions.containsKey(widget.initialLanguage) ? widget.initialLanguage : 'Urdu';
  String query = '';
  late Future<List<dynamic>> data = load();
  Future<List<dynamic>> load() => rootBundle.loadString('assets/hadith/ibn_kathir/${editions[language]}/${widget.number}.json').then((s) => compute(_decodeTafsir, s));
  @override
  Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: Text(widget.title)), body: Column(children: [
    Padding(padding: const EdgeInsets.all(12), child: Wrap(spacing: 8, children: [for (final l in editions.keys) ChoiceChip(label: Text(l), selected: language == l, onSelected: (_) => setState(() { language = l; data = load(); }))])),
    const Text('Tafseer • commentary, not Quran translation'),
    Padding(padding: const EdgeInsets.all(12), child: TextField(decoration: const InputDecoration(labelText: 'Search this Surah or ayah number'), onChanged: (s) => setState(() => query = s.trim().toLowerCase()))),
    Expanded(child: FutureBuilder<List<dynamic>>(future: data, builder: (context, snapshot) {
      if (snapshot.hasError) return const Center(child: Text('Unable to load this edition'));
      if (snapshot.connectionState != ConnectionState.done || !snapshot.hasData) return const Center(child: CircularProgressIndicator());
      final grouped = <String,List<int>>{};
      for (final row in snapshot.data!) { final text = '${row['text']}'; if (text.trim().isNotEmpty) grouped.putIfAbsent(text, () => []).add(int.parse('${row['ayah']}')); }
      final rows = grouped.entries.where((r) => query.isEmpty || r.value.any((n) => '$n' == query) || r.key.toLowerCase().contains(query)).toList();
      if (rows.isEmpty) return const Center(child: Text('No matching commentary'));
      return ListView.builder(itemCount: rows.length, itemBuilder: (context, i) => Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Text('Ayah ${rows[i].value.join(', ')}', style: Theme.of(context).textTheme.titleMedium), const SizedBox(height: 12), SelectableText(rows[i].key, textDirection: language == 'English' ? TextDirection.ltr : TextDirection.rtl, style: const TextStyle(fontSize: 17, height: 1.7))]))));
    }))]));
}
