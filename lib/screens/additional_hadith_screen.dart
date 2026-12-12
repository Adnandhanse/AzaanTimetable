import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter/foundation.dart';
Map<String,dynamic> _decode(String s) => jsonDecode(s) as Map<String,dynamic>;
class AdditionalHadithScreen extends StatelessWidget {
 const AdditionalHadithScreen({super.key});
 @override Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: const Text('Additional Hadith')), body: ListView(children: [
 for(final b in const {'malik':'Muwatta Malik','ahmed':'Musnad Ahmad (partial edition)','darimi':'Sunan al-Darimi (Arabic)'}.entries)
 ListTile(title: Text(b.value), onTap: ()=>Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => _Reader(keyName:b.key,title:b.value))))
 ]));
}
class _Reader extends StatefulWidget {
 final String keyName,title;
 const _Reader({required this.keyName,required this.title});
 @override State<_Reader> createState()=>_ReaderState();
}
class _ReaderState extends State<_Reader> {
 late final Future<Map<String,dynamic>> data;
 String query=''; int? chapter;
 @override void initState(){super.initState();data=rootBundle.loadString('assets/hadith/${widget.keyName}.json').then((s)=>compute(_decode,s));}
 @override Widget build(BuildContext context)=>Scaffold(appBar:AppBar(title:Text(widget.title)),body:FutureBuilder<Map<String,dynamic>>(future:data,builder:(context,s){
 if(s.hasError)return const Center(child:Text('Unable to load collection'));
 if(!s.hasData)return const Center(child:CircularProgressIndicator());
 final d=s.data!; final chapters=(d['chapters'] as List).cast<Map<String,dynamic>>();
 final rows=(d['hadiths'] as List).cast<Map<String,dynamic>>().where((h)=>(chapter==null||h['chapterId']==chapter)&&('${h['idInBook']} ${h['arabic']} ${(h['english'] as Map)['text']} ${(h['english'] as Map)['narrator']}'.toLowerCase().contains(query.toLowerCase()))).toList();
 return Column(children:[const Padding(padding:EdgeInsets.all(8),child:Text('Source edition numbering. Authenticity grades and Urdu translations unavailable in this dataset.')),
 DropdownButton<int>(isExpanded:true,value:chapter,hint:const Text('All chapters'),items:[const DropdownMenuItem<int>(value:null,child:Text('All chapters')),for(final c in chapters) DropdownMenuItem<int>(value:c['id'] as int,child:Text((c['english'] as String).isEmpty?c['arabic'] as String:c['english'] as String,overflow:TextOverflow.ellipsis))],onChanged:(v)=>setState(()=>chapter=v)),
 TextField(decoration:const InputDecoration(hintText:'Search text or number'),onChanged:(v)=>setState(()=>query=v)),
 Expanded(child:rows.isEmpty ? const Center(child:Text('No matching narrations')) : ListView.builder(itemCount:rows.length,itemBuilder:(context,i){final h=rows[i];final e=h['english'] as Map;return Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[Text('${widget.title} • ${h['idInBook']}', style: Theme.of(context).textTheme.titleMedium),SelectableText(h['arabic'] as String,textDirection:TextDirection.rtl,style:const TextStyle(fontSize:24,fontFamily:'Amiri')),if((e['text'] as String).trim().isNotEmpty) SelectableText('${e['narrator']}\n${e['text']}') else const Text('English translation unavailable')])));}))]);}));
}
