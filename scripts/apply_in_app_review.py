#!/usr/bin/env python3
"""Safely merge the review integration into the current Islam Connect checkout.

Only touches four existing files. Never copies a stale replacement over UI,
Firebase, build workflow, or signing files. Run after extracting the patch at
the repository root. --check previews the changes without writing them.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import re
import sys


def insert_once(text: str, anchor: str, replacement: str, label: str) -> str:
    if text.count(anchor) != 1:
        raise ValueError(f"{label}: expected one unique merge anchor; no files changed")
    return text.replace(anchor, replacement, 1)


def add_import(text: str, uri: str, anchor: str, label: str) -> str:
    line = f"import '{uri}';"
    if line in text:
        return text
    return insert_once(text, anchor, anchor + "\n" + line, label)


def pubspec(text: str) -> str:
    if re.search(r"(?m)^name:\s*masjid_alarm_app\s*$", text) is None:
        raise ValueError("pubspec.yaml: this is not the Islam Connect Flutter project")
    pins = {"in_app_review": "2.0.12", "package_info_plus": "8.3.1"}
    extra = []
    for name, version in pins.items():
        found = re.findall(rf"(?m)^  {name}:\s*([^\n#]+)", text)
        if found:
            if len(found) != 1 or found[0].strip() != version:
                raise ValueError(f"pubspec.yaml: existing {name} differs from the tested pin; merge manually")
        else:
            extra.append(f"  {name}: {version}")
    if extra:
        match = re.search(r"(?m)^  shared_preferences:[^\n]+$", text)
        if not match:
            raise ValueError("pubspec.yaml: expected existing shared_preferences dependency")
        text = insert_once(text, match.group(0), match.group(0) + "\n" + "\n".join(extra), "pubspec.yaml")
    return text


def main_dart(text: str) -> str:
    label = "lib/main.dart"
    text = add_import(text, "services/app_review_coordinator.dart",
                      "import 'services/timing_reminder_service.dart';", label)
    if "AppReviewCoordinator.instance.start();" not in text:
        old = "  if (initError == null) {\n    unawaited(_initializeTimingReminders());"
        new = "  if (initError == null) {\n    AppReviewCoordinator.instance.start();\n    unawaited(_initializeTimingReminders());"
        text = insert_once(text, old, new, label)
    return text


def home_dart(text: str) -> str:
    label = "lib/screens/home_screen.dart"
    text = add_import(text, "../services/app_review_coordinator.dart",
                      "import '../services/app_strings.dart';", label)
    if "AppReviewCoordinator.instance.homeReady(context);" not in text:
        old = """    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) DailyHadithCard.maybeShow(context);
    });"""
        new = """    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      // Keep the existing daily reminder. Only consider reviews afterwards,
      // once the home route is visible and the app is in the foreground.
      await DailyHadithCard.maybeShow(context);
      if (mounted) AppReviewCoordinator.instance.homeReady(context);
    });"""
        text = insert_once(text, old, new, label)
    if "AppReviewCoordinator.instance.homeDisposed(context);" not in text:
        old = "  void dispose() {\n    WidgetsBinding.instance.removeObserver(this);"
        new = "  void dispose() {\n    AppReviewCoordinator.instance.homeDisposed(context);\n    WidgetsBinding.instance.removeObserver(this);"
        text = insert_once(text, old, new, label)
    return text


def settings_dart(text: str) -> str:
    label = "lib/screens/settings_screen.dart"
    text = add_import(text, "../widgets/rate_us_tile.dart",
                      "import '../theme/app_theme.dart';", label)
    if "RateUsTile()" not in text:
        # Insert a tile adjacent to About & credits, without touching existing
        # theme choices, other settings or the support email.
        old = "          // CREDITS AND LICENCES."
        new = "          const RateUsTile(),\n          const Divider(),\n          // CREDITS AND LICENCES."
        text = insert_once(text, old, new, label)
    return text


TRANSFORMS = {
    "pubspec.yaml": pubspec,
    "lib/main.dart": main_dart,
    "lib/screens/home_screen.dart": home_dart,
    "lib/screens/settings_screen.dart": settings_dart,
}
REQUIRED_NEW = (
    "lib/services/app_review_service.dart",
    "lib/services/app_review_coordinator.dart",
    "lib/widgets/rate_us_tile.dart",
    "test/app_review_service_test.dart",
    "test/rate_us_tile_test.dart",
    "test/app_review_integration_test.dart",
)


def apply(root: Path, check: bool = False) -> list[str]:
    missing = [name for name in REQUIRED_NEW if not (root / name).is_file()]
    if missing:
        raise ValueError("Extract the patch into the repository root first. Missing: " + ", ".join(missing))
    changes = {}
    for name, transform in TRANSFORMS.items():
        path = root / name
        raw = path.read_bytes()
        original = raw.decode("utf-8")
        # Keep CRLF where the source already uses it.
        newline = "\r\n" if "\r\n" in original else "\n"
        normalized = original.replace("\r\n", "\n")
        result = transform(normalized).replace("\n", newline)
        if result != original:
            changes[name] = result.encode("utf-8")
    # All anchors and dependencies are validated before any modification.
    if not check:
        originals = {}
        try:
            for name, data in changes.items():
                path = root / name
                originals[name] = path.read_bytes()
                path.write_bytes(data)
        except OSError:
            for name, raw in originals.items():
                (root / name).write_bytes(raw)
            raise
    return list(changes)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        changed = apply(args.repo.resolve(), args.check)
    except (OSError, ValueError) as error:
        print("Merge stopped safely:", error, file=sys.stderr)
        sys.exit(1)
    if changed:
        print("Would update:" if args.check else "Updated:")
        for name in changed:
            print("  " + name)
    else:
        print("Review integration is already applied.")
    print("No Firebase, alarm, build workflow, or other design files changed.")
