import 'package:flutter/material.dart';
import 'dart:convert';
import 'package:flutter/services.dart';
import '../models/quran.dart';
import '../services/app_strings.dart';
import '../theme/app_theme.dart';

/// Only source footnotes; never generates commentary or rewrites translation.
class QuranExplanationLink extends StatelessWidget {
  const QuranExplanationLink({super.key, required this.verse, required this.surah});
  final QuranVerse verse;
  final int surah;

  @override
  Widget build(BuildContext context) {

    final rtl = RegExp(r'[\u0600-\u06FF]').hasMatch(verse.footnotes);
    final label = S.isUrdu ? 'تفسیر / وضاحت' : 'Tafseer / Explanation';
    final source = rtl
        ? 'QuranEnc.com • Urdu Junagarhi edition v1.1.3 • source footnotes'
        : 'QuranEnc.com • Hilali & Muhsin Khan v1.1.2 • source footnotes';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      TextButton(onPressed: () => showDialog<void>(context: context, builder: (_) => IbnKathirDialog(surah: surah, ayah: verse.number)), child: const Text("Tafseer Ibn Kathir")),
      if (verse.footnotes.trim().isNotEmpty) Align(
      alignment: rtl ? Alignment.centerRight : Alignment.centerLeft,
      child: TextButton(
        style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 0)),
        onPressed: () => showDialog<void>(
          context: context,
          builder: (dialogContext) => AlertDialog(
            title: Text('$label • $surah:${verse.number}'),
            content: SizedBox(
              width: double.maxFinite,
              child: SingleChildScrollView(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Text(
                    S.isUrdu
                        ? 'یہ اس ترجمے کے وضاحتی حواشی ہیں، الگ مکمل تفسیر نہیں۔'
                        : 'Explanatory notes supplied with this translation; not a separate complete tafsir.',
                    textDirection: S.isUrdu ? TextDirection.rtl : TextDirection.ltr,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 14),
                  SelectableText(
                    verse.footnotes,
                    textDirection: rtl ? TextDirection.rtl : TextDirection.ltr,
                    style: AppText.translationFor(verse.footnotes).copyWith(
                      color: Theme.of(context).colorScheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 18),
                  Text(source, style: Theme.of(context).textTheme.bodySmall),
                ]),
              ),
            ),
            actions: [TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: Text(S.isUrdu ? 'بند کریں' : 'Close'),
            )],
          ),
        ),
        child: Text(label, style: const TextStyle(decoration: TextDecoration.underline)),
      ),
    )]);
  }
}

class IbnKathirDialog extends StatefulWidget {
 final int surah, ayah;
 const IbnKathirDialog({super.key, required this.surah,required this.ayah});
 @override State<IbnKathirDialog> createState()=>IbnKathirDialogState();
}
class IbnKathirDialogState extends State<IbnKathirDialog> {
 String lang='en-tafisr-ibn-kathir';
 late Future<String> content;
 @override void initState(){super.initState();content=load();}
 Future<String> load() async {
 final raw=await rootBundle.loadString('assets/hadith/ibn_kathir/$lang/${widget.surah}.json');
 final rows=jsonDecode(raw) as List;
 for(final r in rows){if(r['ayah'].toString()==widget.ayah.toString())return r['text'] as String;}
 return 'Source entry unavailable';
 }
 @override Widget build(BuildContext context)=>AlertDialog(title:Text('Ibn Kathir • ${widget.surah}:${widget.ayah}'),content:SizedBox(width:double.maxFinite,child:Column(mainAxisSize:MainAxisSize.min,children:[DropdownButton<String>(value:lang,isExpanded:true,items:const [DropdownMenuItem(value:'en-tafisr-ibn-kathir',child:Text('English (abridged)')),DropdownMenuItem(value:'ar-tafsir-ibn-kathir',child:Text('Arabic')),DropdownMenuItem(value:'tafseer-ibn-e-kaseer-urdu',child:Text('Urdu'))],onChanged:(v){if(v!=null)setState((){lang=v;content=load();});}),Flexible(child:FutureBuilder<String>(future:content,builder:(context,s){if(s.hasError)return const Text('Unable to load source');if(s.connectionState!=ConnectionState.done)return const Center(child:CircularProgressIndicator());return SingleChildScrollView(child:SelectableText(s.data??'',textDirection:lang.startsWith('en')?TextDirection.ltr:TextDirection.rtl));}))])),actions:[TextButton(onPressed:()=>Navigator.of(context).pop(),child:const Text('Close'))]);
}
