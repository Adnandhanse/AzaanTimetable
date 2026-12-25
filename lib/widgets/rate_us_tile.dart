import 'package:flutter/material.dart';

import '../services/app_review_service.dart';
import '../services/app_strings.dart';
import '../theme/app_theme.dart';

/// Permanent entry independent of the one-time automatic review request.
class RateUsTile extends StatefulWidget {
  const RateUsTile({super.key, this.openStore});

  final Future<bool> Function()? openStore;

  @override
  State<RateUsTile> createState() => _RateUsTileState();
}

class _RateUsTileState extends State<RateUsTile> {
  bool _opening = false;

  Future<void> _open() async {
    if (_opening) return;
    setState(() => _opening = true);
    bool opened = false;
    try {
      opened =
          await (widget.openStore ?? AppReviewService.openPlayStoreListing)();
    } catch (_) {
      // A failed listing action must never affect Settings.
    }
    if (!mounted) return;
    setState(() => _opening = false);
    if (!opened) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            S.tr(
              'Could not open Google Play. Please try again.',
              'گوگل پلے نہیں کھل سکا۔ دوبارہ کوشش کریں۔',
            ),
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) => ListTile(
    leading: Icon(Icons.star_outline_rounded, color: AppColors.emerald),
    title: Text(S.tr('Rate Us on Google Play', 'گوگل پلے پر ریٹنگ دیں')),
    trailing: _opening
        ? const SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(strokeWidth: 2),
          )
        : const Icon(Icons.chevron_right, size: 18),
    onTap: _opening ? null : _open,
  );
}
