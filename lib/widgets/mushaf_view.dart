import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../data/ruku_boundaries.dart';
import '../data/sajdah_verses.dart';
import '../data/tajweed_data.dart';
import '../services/quran_tajweed_style.dart';
import '../models/quran.dart';
import '../theme/app_theme.dart';

/// One paginated page: its text, and which verses fall on it.
class _MushafPage {
  const _MushafPage({
    required this.lineRanges,
    required this.firstVerse,
    required this.lastVerse,
    required this.firstIndex,
    required this.lastIndex,
  });

  final List<(int, int)> lineRanges;
  final int firstVerse;
  final int lastVerse;
  final int firstIndex;
  final int lastIndex;
}

/// Arabic-only reader with 15 measured Arabic rows on every full page.
class MushafView extends StatefulWidget {
  const MushafView({
    super.key,
    required this.verses,
    this.fontSize = 26,
    this.numberRukuByJuz = false,
    this.onMarkIndex,
    this.markedIndex,
    this.initialVerseIndex,
    this.sajdahIndices = const <int>{},
    this.surahForIndex,
    this.surahNameForIndex,
  });

  /// Any run of verses - a whole surah, or the span a juz covers.
  final List<QuranVerse> verses;
  final double fontSize;
  final bool numberRukuByJuz;

  /// Save the reading position. Receives the INDEX of the first verse on the
  /// current page, not its number.
  final void Function(int firstVerseIndexOnPage)? onMarkIndex;

  final int? markedIndex;
  final int? initialVerseIndex;

  /// Indices of verses at which a sajdah is marked.
  ///
  /// INDICES, not verse numbers - a juz spans several surahs, so ayah 15 is
  /// ambiguous, exactly as it was for the bookmark.
  final Set<int> sajdahIndices;

  /// Which surah a given verse index belongs to, for the Ruku indicator.
  ///
  /// A surah screen always answers with its own surah number; a juz screen
  /// answers per-index, since a juz runs across several surahs. Omitted
  /// entirely, the Ruku indicator just does not show - this is optional
  /// context, not something MushafView can work out on its own from a flat
  /// verse list.
  final int Function(int index)? surahForIndex;
  final String Function(int index)? surahNameForIndex;

  @override
  State<MushafView> createState() => _MushafViewState();
}

class _MushafViewState extends State<MushafView> {
  final PageController _controller = PageController();

  int _page = 0;
  final Map<int, String> _colourMarks = {};
  static const int _linesPerPage = 15;
  String _readingText = '';
  final Map<int, String> _surahOpenings = {};

  List<_MushafPage>? _pages;

  bool _jumpedToInitial = false;
  double? _cachedWidth;
  bool? _cachedJuzNumbering;
  List<QuranVerse>? _cachedVerses;
  double? _cachedFontSize;
  TextScaler? _cachedTextScaler;
  bool? _cachedTajweed;

  static const double _rukuGutter = 25;
  static const _viewportPadding = EdgeInsets.fromLTRB(7, 5, 7, 5);
  final Map<int, int> _rukuEndDigits = {};
  final Map<int, String?> _sajdahEnds = {};
  static const double _lineSpacing = 1.34;
  static const String _mushafFont = 'MushafUthmani';
  // These exact Tanzil combining signs displayed a standalone placeholder
  // in the bundled KFGQPC font during the shaping check. Keep the original
  // characters and use the existing PDMS face for the complete affected word.
  // Never remove, normalize or replace a sign in Qur'an text.
  static final RegExp _needsExistingFont =
      RegExp(r'[ۣ۪ۭ۟۫]');
  static final String _bismillah = tajweedData['1:1']![0] as String;
  // The bundled edition retains an extra shadda in the openings of 95 and 97.
  static final String _bismillahWithShadda = 'بّ${_bismillah.substring(1)}';

  static String? _openingPrefix(String text) {
    if (text.startsWith('$_bismillah ')) return _bismillah;
    if (text.startsWith('$_bismillahWithShadda ')) return _bismillahWithShadda;
    return null;
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  // The native ornate ayah medallion belongs to the unmodified Mushaf font.
  static final RegExp _ayahMarker = RegExp(r'﴿[٠-٩]+﴾');

  List<TextSpan> _spans(
    String pageText, {
    required TextStyle bodyStyle,
    required TextStyle markerStyle,
    int charStart = 0,
  }) {
    final spans = <TextSpan>[];
    final dark = Theme.of(context).brightness == Brightness.dark;
    void addBody(int start, int end) {
      if (start >= end) return;
      // Group consecutive compatible words; a whole Juz should not allocate
      // a separate Flutter text run for every word when Tajweed is disabled.
      final body = pageText.substring(start, end);
      var at = 0;
      void append(int a, int b, TextStyle style) {
        if (a < b) {
          spans.addAll(QuranTajweedStyle.spans(
            body.substring(a, b), style, _colourMarks, dark,
            offset: charStart + start + a,
          ));
        }
      }
      for (final match in RegExp(r'[^ \n]+').allMatches(body)) {
        if (!_needsExistingFont.hasMatch(match.group(0)!)) continue;
        append(at, match.start, bodyStyle);
        append(match.start, match.end,
            bodyStyle.copyWith(fontFamily: AppFonts.quran));
        at = match.end;
      }
      append(at, body.length, bodyStyle);
    }

    var last = 0;
    for (final marker in _ayahMarker.allMatches(pageText)) {
      addBody(last, marker.start);
      spans.add(TextSpan(text: marker.group(0), style: markerStyle));
      last = marker.end;
    }
    addBody(last, pageText.length);
    return spans;
  }

  static String _arabicDigits(int n) {
    const List<String> digits = <String>[
      '\u0660',
      '\u0661',
      '\u0662',
      '\u0663',
      '\u0664',
      '\u0665',
      '\u0666',
      '\u0667',
      '\u0668',
      '\u0669',
    ];

    return n
        .toString()
        .split('')
        .map((String c) => digits[int.parse(c)])
        .join();
  }

  /// The whole run as one flowing string, plus the character offset each verse
  /// starts at.
  (String, List<int>) _flow() {
    _colourMarks.clear();
    _surahOpenings.clear();
    _rukuEndDigits.clear();
    _sajdahEnds.clear();
    final StringBuffer buffer = StringBuffer();
    final List<int> starts = <int>[];

    bool afterFatihaBismillah = false;
    int juzRuku = 0;
    for (int index = 0; index < widget.verses.length; index++) {
      final QuranVerse verse = widget.verses[index];
      final verseText = verse.arabicText.trim();
      final verseSurah = widget.surahForIndex?.call(index);
      final opensSurah = verse.number == 1;
      final prefix = opensSurah && verseSurah != 9
          ? _openingPrefix(verseText)
          : null;
      if (index > 0) {
        buffer.write(opensSurah || afterFatihaBismillah ? '\n' : ' ');
      }
      afterFatihaBismillah = opensSurah && verseSurah == 1 &&
          verseText == _bismillah;
      starts.add(buffer.length);
      final surahName = opensSurah ? widget.surahNameForIndex?.call(index) : null;
      if (surahName != null && surahName.isNotEmpty) {
        _surahOpenings[buffer.length] = surahName;
      }
      if (verseSurah != null) {
        final marks = QuranTajweedStyle.marks(verseSurah, verse.number, verseText);
        for (final entry in marks.entries) {
          _colourMarks[buffer.length + entry.key] = entry.value;
        }
      }
      // Replace only the separator space: all Tajweed offsets stay valid.
      if (prefix != null) {
        buffer
          ..write(prefix)
          ..write('\n')
          ..write(verseText.substring(prefix.length + 1));
      } else {
        buffer.write(verseText);
      }
      // The no-break space keeps the original ayah end with its medallion.
      buffer.write('\u00A0');
      final markerStart = buffer.length;
      buffer.write('﴿${_arabicDigits(verse.number)}﴾');
      final ruku = verseSurah == null ? null : rukuAt(verseSurah, verse.number);
      if (ruku != null && ruku.$3 == verse.number) {
        juzRuku++;
        _rukuEndDigits[markerStart] =
            widget.numberRukuByJuz ? juzRuku : ruku.$1;
      }
      if (widget.sajdahIndices.contains(index)) {
        _sajdahEnds[markerStart] = verseSurah == null
            ? null
            : SajdahVerses.noteFor(verseSurah, verse.number);
      }
    }

    return (buffer.toString(), starts);
  }

  int _verseIndexAt(List<int> starts, int charOffset) {
    int low = 0;
    int high = starts.length - 1;
    int best = 0;

    while (low <= high) {
      final int middle = (low + high) ~/ 2;

      if (starts[middle] <= charOffset) {
        best = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }

    return best;
  }

  /// Lays out the entire text once and creates page breaks from the actual
  /// Flutter line metrics.
  List<_MushafPage> _paginate({
    required TextStyle style,
    required TextStyle markerStyle,
    required double maxWidth,
    required TextScaler textScaler,
  }) {
    final (String text, List<int> starts) = _flow();

    _readingText = text;

    if (text.isEmpty || starts.isEmpty) {
      return const <_MushafPage>[];
    }

    // Built from the SAME mixed-style spans the page actually renders (see
    // _spans), not a uniform-style approximation - otherwise the ayah-marker
    // run's real (smaller, different-font) width wouldn't match what this
    // layout assumed, and computed line/page breaks could drift from where
    // Text.rich actually wraps.
    final TextPainter textPainter = TextPainter(
      text: TextSpan(
        children: _spans(text, bodyStyle: style, markerStyle: markerStyle),
      ),
      textDirection: TextDirection.rtl,
      textAlign: TextAlign.center,
      textScaler: textScaler,
    )..layout(maxWidth: maxWidth);

    final List<LineMetrics> lines = textPainter.computeLineMetrics();


    // Record each shaped row once. Render those exact slices instead of
    // letting each page wrap the text again and change the row count.
    var ranges = <(int, int)>[];
    for (final line in lines) {
      final position = textPainter.getPositionForOffset(
        Offset(line.left + line.width / 2,
            line.baseline + (line.descent - line.ascent) / 2),
      );
      final boundary = textPainter.getLineBoundary(position);
      if (boundary.start < 0 || boundary.end > text.length) continue;
      final raw = text.substring(boundary.start, boundary.end);
      final content = raw.trim();
      if (content.isEmpty) continue;
      final start = boundary.start + raw.length - raw.trimLeft().length;
      final end = start + content.length;
      if (ranges.isEmpty || start >= ranges.last.$2) {
        ranges.add((start, end));
      }
    }
    textPainter.dispose();

    // Do not permit a layout engine's visual-line boundary to omit any
    // non-whitespace source characters. Fall back to measured whole words
    // only when the returned offsets are not a complete partition.
    var consumed = 0;
    var complete = ranges.isNotEmpty;
    for (final (start, end) in ranges) {
      if (start < consumed || text.substring(consumed, start).trim().isNotEmpty) {
        complete = false;
        break;
      }
      consumed = end;
    }
    final markerSplit = ranges.any((r) =>
        (r.$1 > 0 && text[r.$1 - 1] == '\u00A0') ||
        _ayahMarker.allMatches(text.substring(r.$1, r.$2)).length !=
            '﴿'.allMatches(text.substring(r.$1, r.$2)).length ||
        _ayahMarker.allMatches(text.substring(r.$1, r.$2)).length !=
            '﴾'.allMatches(text.substring(r.$1, r.$2)).length);
    if (!complete || markerSplit || text.substring(consumed).trim().isNotEmpty) {
      ranges = _fallbackRows(text, style, markerStyle, maxWidth, textScaler);
    }

    final pages = <_MushafPage>[];
    for (int first = 0; first < ranges.length; first += _linesPerPage) {
      final end = math.min(first + _linesPerPage, ranges.length);
      final pageRows = ranges.sublist(first, end);
      final firstIndex = _verseIndexAt(starts, pageRows.first.$1);
      final lastIndex = _verseIndexAt(starts, pageRows.last.$2 - 1);
      pages.add(_MushafPage(
        lineRanges: pageRows,
        firstVerse: widget.verses[firstIndex].number,
        lastVerse: widget.verses[lastIndex].number,
        firstIndex: firstIndex,
        lastIndex: lastIndex,
      ));
    }

    return pages;
  }

  List<(int, int)> _fallbackRows(
      String text, TextStyle style, TextStyle markerStyle,
      double maxWidth, TextScaler scaler) {
    final rows = <(int, int)>[];
    int? first;
    int? last;
    for (final word in RegExp(r'[^ \n]+').allMatches(text)) {
      if (first != null && last != null) {
        final hardBreak = text.substring(last, word.start).contains('\n');
        var tooWide = hardBreak;
        if (!hardBreak) {
          final painter = TextPainter(
            text: TextSpan(children: _spans(
              text.substring(first, word.end), bodyStyle: style,
              markerStyle: markerStyle, charStart: first,
            )),
            textDirection: TextDirection.rtl, textScaler: scaler,
            maxLines: 1,
          )..layout();
          tooWide = painter.width > maxWidth;
          painter.dispose();
        }
        if (tooWide) {
          rows.add((first, last));
          first = null;
        }
      }
      first ??= word.start;
      last = word.end;
    }
    if (first != null && last != null) rows.add((first, last));
    return rows;
  }

  @override
  Widget build(BuildContext context) {
    final textScaler = MediaQuery.textScalerOf(context);
    final dark = Theme.of(context).brightness == Brightness.dark;
    final frameColor = dark ? AppColors.gold : const Color(0xFF99723C);
    final openingFill = Color.lerp(AppColors.ivory, AppColors.gold, dark ? .12 : .08)!;
    final pageFill = AppColors.ivory;
    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        // Leave room for the compact page controls and a Surah heading.
        // Use one point size for all Arabic rows at a given viewport.
        final fitSize = math.max(1.0,
          (constraints.maxHeight - 88) / (_linesPerPage * _lineSpacing));
        final readingSize = math.min(
          textScaler.scale(widget.fontSize), fitSize,
        );
        const pageScaler = TextScaler.noScaling;
        final TextStyle style = AppText.quranAyah.copyWith(
          fontFamily: _mushafFont,
          fontWeight: FontWeight.w400,
          fontSize: readingSize,
          height: _lineSpacing,
          color: AppColors.text,
        );

        final TextStyle markerStyle = style.copyWith(
          color: AppColors.text,
        );

        const double gutter = 5;
        const double framePadding = 5;
        final double pageWidth =
            math.max(1.0, constraints.maxWidth - _viewportPadding.horizontal);
        // The Ruku/Sajda gutter sits INSIDE the frame, not on the text.
        final double maxWidth = math.max(1.0,
            pageWidth - framePadding * 2 - _rukuGutter - gutter * 2);
        if (_pages == null ||
            _cachedWidth != maxWidth ||
            _cachedJuzNumbering != widget.numberRukuByJuz ||
            _cachedVerses != widget.verses ||
            _cachedFontSize != readingSize ||
            _cachedTextScaler != textScaler ||
            _cachedTajweed != QuranTajweedStyle.enabled) {
          _pages = _paginate(
            style: style,
            markerStyle: markerStyle,
            maxWidth: maxWidth,
            textScaler: pageScaler,
          );

          _cachedWidth = maxWidth;
          _cachedJuzNumbering = widget.numberRukuByJuz;
          _cachedVerses = widget.verses;
          _cachedFontSize = readingSize;
          _cachedTextScaler = textScaler;
          _cachedTajweed = QuranTajweedStyle.enabled;
        }

        final List<_MushafPage> pages = _pages!;

        if (pages.isEmpty) {
          return const Center(
            child: CircularProgressIndicator(),
          );
        }

        // Resume once, after pagination exists.
        final int? resumeAt = widget.initialVerseIndex;

        if (!_jumpedToInitial && resumeAt != null) {
          _jumpedToInitial = true;

          for (int i = 0; i < pages.length; i++) {
            if (resumeAt >= pages[i].firstIndex &&
                resumeAt <= pages[i].lastIndex) {
              if (i != 0) {
                WidgetsBinding.instance.addPostFrameCallback((_) {
                  if (mounted && _controller.hasClients) {
                    _controller.jumpToPage(i);

                    setState(() {
                      _page = i;
                    });
                  }
                });
              }

              break;
            }
          }
        }

        final int safePage =
            _page.clamp(0, pages.length - 1);

        final _MushafPage current = pages[safePage];

        final bool markedHere =
            widget.markedIndex != null &&
            widget.markedIndex! >= current.firstIndex &&
            widget.markedIndex! <= current.lastIndex;

        return Column(
          children: <Widget>[
            // Page information and bookmark control at the top.
            Padding(
              padding: const EdgeInsets.fromLTRB(
                9,
                0,
                4,
                0,
              ),
              child: Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      'Page ${safePage + 1} of ${pages.length}',
                      style: AppText.caption.copyWith(color: AppColors.textMuted),
                    ),
                  ),
                  if (widget.onMarkIndex != null)
                    TextButton.icon(
                      onPressed: () {
                        widget.onMarkIndex!(
                          current.firstIndex,
                        );
                      },
                      icon: Icon(
                        markedHere
                            ? Icons.bookmark
                            : Icons.bookmark_border,
                        size: 18,
                        color: markedHere
                            ? AppColors.emerald
                            : AppColors.textMuted,
                      ),
                      label: Text(
                        markedHere ? 'Saved' : 'Save page',
                        style: AppText.caption.copyWith(
                          color: markedHere
                              ? AppColors.emerald
                              : AppColors.textMuted,
                        ),
                      ),
                      style: TextButton.styleFrom(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 6,
                          vertical: 3,
                        ),
                        minimumSize: Size.zero,
                        tapTargetSize:
                            MaterialTapTargetSize.shrinkWrap,
                      ),
                    ),
                ],
              ),
            ),

            Expanded(
              child: PageView.builder(
                controller: _controller,
                reverse: true,
                itemCount: pages.length,
                onPageChanged: (int index) {
                  setState(() {
                    _page = index;
                  });
                },
                itemBuilder: (
                  BuildContext context,
                  int index,
                ) {
                  final data = pages[index];
                  final blocks = <Widget>[];
                  for (final (rowStart, rowEnd) in data.lineRanges) {
                    final openingName = _surahOpenings[rowStart];
                    final content = _readingText.substring(rowStart, rowEnd);
                    final isBismillah = content == _bismillah ||
                        content == _bismillahWithShadda ||
                        content.startsWith('$_bismillah\u00A0﴿');
                    final alignment = isBismillah
                        ? TextAlign.center
                        : TextAlign.start;
                    TextSpan spanFor(double spacing) => TextSpan(
                      children: _spans(content, charStart: rowStart,
                        bodyStyle: style.copyWith(wordSpacing: spacing),
                        markerStyle: markerStyle.copyWith(wordSpacing: spacing)),
                    );
                    TextPainter measure(TextSpan span) => TextPainter(
                      text: span,
                      textDirection: TextDirection.rtl,
                      textAlign: alignment,
                      maxLines: 1,
                      textScaler: pageScaler,
                    )..layout();
                    // Justify by inter-word space only, and cap the extra
                    // spacing so short final rows never acquire huge gaps.
                    // Text and Arabic glyphs remain unchanged.
                    var span = spanFor(0);
                    final natural = measure(span);
                    final naturalWidth = natural.width;
                    natural.dispose();
                    final gapCount = ' '.allMatches(content).length;
                    if (!isBismillah && gapCount > 0 &&
                        naturalWidth >= maxWidth * .80 && naturalWidth < maxWidth) {
                      final extra = math.min(readingSize * .12,
                          (maxWidth - naturalWidth) / gapCount);
                      final candidate = spanFor(extra);
                      final check = measure(candidate);
                      if (check.width <= maxWidth + .1) span = candidate;
                      check.dispose();
                    }

                    final rukuNumbers = <int>[];
                    final sajdahNotes = <String?>[];
                    for (final marker in _ayahMarker.allMatches(content)) {
                      final position = rowStart + marker.start;
                      final number = _rukuEndDigits[position];
                      if (number != null) rukuNumbers.add(number);
                      if (_sajdahEnds.containsKey(position)) {
                        sajdahNotes.add(_sajdahEnds[position]);
                      }
                    }
                    final markerLabel = [
                      for (final n in rukuNumbers) 'End of Ruku $n',
                      for (final note in sajdahNotes)
                        note == null ? 'Sajdah of recitation' : 'Sajdah: $note',
                    ].join('; ');
                    final rowText = RichText(
                      key: ValueKey('mushaf-row-$rowStart'),
                      text: span,
                      textDirection: TextDirection.rtl,
                      textAlign: alignment,
                      softWrap: false,
                      maxLines: 1,
                      overflow: TextOverflow.visible,
                      textScaler: pageScaler,
                    );
                    final ruledText = Stack(
                      clipBehavior: Clip.none,
                      children: [
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: gutter),
                          child: SizedBox(
                            width: maxWidth,
                            child: naturalWidth > maxWidth + .1
                                ? FittedBox(
                                    fit: BoxFit.scaleDown,
                                    alignment: isBismillah
                                        ? Alignment.center
                                        : Alignment.centerRight,
                                    child: rowText,
                                  )
                                : rowText,
                          ),
                        ),
                        if (markerLabel.isNotEmpty)
                          Positioned(
                            left: -_rukuGutter + 2,
                            width: _rukuGutter - 3,
                            top: 0,
                            bottom: 0,
                            child: Semantics(
                              label: markerLabel,
                              child: ExcludeSemantics(
                                child: Tooltip(
                                  message: markerLabel,
                                  child: FittedBox(
                                    fit: BoxFit.scaleDown,
                                    child: Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        if (rukuNumbers.isNotEmpty)
                                          Text('ع ${rukuNumbers.map(_arabicDigits).join('، ')}',
                                            textDirection: TextDirection.rtl,
                                            style: markerStyle.copyWith(
                                              fontFamily: AppFonts.arabic,
                                              fontSize: 12, height: 1.15,
                                              color: AppColors.emerald,
                                            )),
                                        if (sajdahNotes.isNotEmpty)
                                          Text(sajdahNotes.any((n) => n != null)
                                              ? 'سجدة*' : 'سجدة',
                                            textDirection: TextDirection.rtl,
                                            style: markerStyle.copyWith(
                                              fontFamily: AppFonts.arabic,
                                              fontSize: 11, height: 1.15,
                                              color: AppColors.emerald,
                                            )),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ],
                    );
                    if (openingName != null) {
                      blocks.add(Container(
                        decoration: BoxDecoration(
                          color: openingFill,
                          border: Border(
                            top: BorderSide(color: frameColor),
                            bottom: BorderSide(color: frameColor),
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Padding(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: gutter, vertical: 0,
                                ),
                                child: Text(
                                  openingName,
                                  textAlign: TextAlign.center,
                                  textDirection: TextDirection.rtl,
                                  style: style.copyWith(
                                    color: AppColors.emerald,
                                    fontSize: readingSize * .76,
                                    height: 1.15,
                                  ),
                                ),
                              ),

                          ],
                        ),
                      ));
                    }
                    blocks.add(ruledText);
                  }
                  // Keep the frame at the actual viewport width. Scaling the
                  // entire page made the gold rules almost disappear on small
                  // phones; only the content may scroll when height is limited.
                  final Widget page = Padding(
                    padding: _viewportPadding,
                    child: Align(
                      alignment: Alignment.topCenter,
                      child: Container(
                        key: ValueKey('mushaf-outer-frame-$index'),
                        width: pageWidth,
                        color: pageFill,
                        padding: const EdgeInsets.all(framePadding),
                        foregroundDecoration: BoxDecoration(
                          border: Border.all(color: frameColor, width: 1.8),
                        ),
                        child: Container(
                          key: ValueKey('mushaf-inner-frame-$index'),
                          foregroundDecoration: BoxDecoration(
                            border: Border.all(color: frameColor, width: .9),
                          ),
                          padding: const EdgeInsets.symmetric(vertical: 5),
                          child: SingleChildScrollView(
                            primary: false,
                            child: Padding(
                              padding: const EdgeInsets.only(left: _rukuGutter),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: blocks,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  );

                  return _PageTurn(
                    key: ValueKey('mushaf-page-$index'),
                    controller: _controller,
                    index: index,
                    child: page,
                  );
                },
              ),
            ),
          ],
        );
      },
    );
  }
}

/// Hinge-style page turn rather than a true paper curl.
///
/// A true curl would require mesh deformation / shader rendering.
class _PageTurn extends StatelessWidget {
  const _PageTurn({
    super.key,
    required this.controller,
    required this.index,
    required this.child,
  });

  final PageController controller;
  final int index;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: controller,
      builder: (BuildContext context, Widget? _) {
        double delta = 0;

        if (controller.hasClients &&
            controller.position.haveDimensions &&
            controller.page != null) {
          delta = controller.page! - index;
        }

        final double t =
            delta.clamp(-1.0, 1.0);

        final Alignment hinge = t >= 0
            ? Alignment.centerLeft
            : Alignment.centerRight;

        final Matrix4 transform = Matrix4.identity()
          ..setEntry(3, 2, 0.0016)
          ..rotateY(t * math.pi * 0.5);

        final double shade =
            (t.abs() * 0.45).clamp(0.0, 0.45);

        return Transform(
          alignment: hinge,
          transform: transform,
          child: Stack(
            fit: StackFit.passthrough,
            children: <Widget>[
              child,
              if (shade > 0.001)
                Positioned.fill(
                  child: IgnorePointer(
                    child: Container(
                      margin: _MushafViewState._viewportPadding,
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: t >= 0
                              ? Alignment.centerLeft
                              : Alignment.centerRight,
                          end: t >= 0
                              ? Alignment.centerRight
                              : Alignment.centerLeft,
                          colors: <Color>[
                            Colors.black.withOpacity(shade),
                            Colors.black.withOpacity(
                              shade * 0.15,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}
