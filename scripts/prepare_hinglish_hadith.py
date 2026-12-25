#!/usr/bin/env python3
"""Prepare/import reviewed Roman Urdu text without changing original references.

No API calls, automatic translation, or matching across different editions.
A person must review the meaning and confirm redistribution permission.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path

CORE = ("bukhari", "muslim", "abudawud", "tirmidhi", "nasai", "ibnmajah")
EXTRA = ("malik", "ahmed", "darimi")
BOOKS = CORE + EXTRA


def read(path):
    raw = path.read_bytes()
    return json.loads(raw), hashlib.sha256(raw).hexdigest()


def dump(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def key(number):
    # Preserve fractions (e.g. 402.2) instead of truncating them.
    if type(number) is float and number.is_integer():
        return str(int(number))
    return str(number)


def index(rows, key_name):
    result = {}
    for row in rows:
        ident = key(row[key_name])
        if ident in result:
            raise ValueError(f"Duplicate source ID: {ident}")
        result[ident] = row
    return result


def sources(root, book):
    folder = root / "assets" / "hadith"
    if book in CORE:
        base, h1 = read(folder / f"eng_{book}.json")
        arabic, h2 = read(folder / f"ara_{book}.json")
        urdu, h3 = read(folder / f"urd_{book}.json")
        a = index(arabic["hadiths"], "hadithnumber")
        u = index(urdu["hadiths"], "hadithnumber")
        rows = {}
        for ident, row in index(base["hadiths"], "hadithnumber").items():
            ar = a.get(ident)
            if ar is None or ar.get("reference") != row.get("reference"):
                raise ValueError(f"Arabic ID/reference mismatch: {ident}")
            ur = u.get(ident)
            ar_text = ar.get("text", "")
            en_text = row.get("text", "")
            ur_text = ur.get("text", "") if ur and ur.get("reference") == row.get("reference") else ""
            if any(t.strip() for t in (ar_text, en_text, ur_text)):
                rows[ident] = {"arabic": ar_text, "english": en_text, "urdu": ur_text}
        return base, {"english": h1, "arabic": h2, "urdu": h3}, rows
    base, h = read(folder / f"{book}.json")
    rows = {}
    for ident, row in index(base["hadiths"], "idInBook").items():
        en = row.get("english") or {}
        rows[ident] = {"arabic": row.get("arabic", ""),
                       "english": "\n".join(x for x in (en.get("narrator", ""), en.get("text", "")) if x)}
    return base, {"original": h}, rows


def prepare(root, book, target):
    _, hashes, rows = sources(root, book)
    dump(target, {
        "book": book, "source_hashes": hashes,
        "translation_source": "", "permission": "", "reviewed_by": "",
        "rows": [{"id": ident, **texts, "roman": ""} for ident, texts in rows.items()],
    })
    print(f"Exported {len(rows)} review rows to {target}")


def import_reviewed(root, book, target):
    base, hashes, rows = sources(root, book)
    reviewed, _ = read(target)
    if reviewed.get("book") != book or reviewed.get("source_hashes") != hashes:
        raise ValueError("Source edition differs. Export a fresh review template from this repo.")
    for field in ("translation_source", "permission", "reviewed_by"):
        if not isinstance(reviewed.get(field), str) or not reviewed[field].strip():
            raise ValueError(f"Missing {field}; permission and review are required.")
    translations = {}
    for row in reviewed["rows"]:
        ident = str(row["id"])
        if ident in translations or ident not in rows:
            raise ValueError(f"Duplicate or unknown ID: {ident}")
        if any(row.get(k) != v for k, v in rows[ident].items()):
            raise ValueError(f"Source text modified for ID {ident}")
        roman = row.get("roman", "")
        if not isinstance(roman, str) or not re.search(r"[A-Za-z]", roman):
            raise ValueError(f"Missing Roman Urdu text for ID {ident}")
        translations[ident] = roman.strip()
    if translations.keys() != rows.keys():
        raise ValueError("At least one source narration is missing. Do not publish a partial translation as complete.")
    provenance = {"translationSource": reviewed["translation_source"],
                  "translationPermission": reviewed["permission"],
                  "reviewedBy": reviewed["reviewed_by"], "sourceHashes": hashes}
    if book in CORE:
        base["metadata"].update(provenance)
        for row in base["hadiths"]:
            ident = key(row["hadithnumber"])
            row["arabicText"] = rows.get(ident, {}).get("arabic", "")
            row["text"] = translations.get(ident, "")
        base["hadiths"] = [r for r in base["hadiths"] if key(r["hadithnumber"]) in translations]
    else:
        base["romanMetadata"] = provenance
        for row in base["hadiths"]:
            row["roman"] = translations[key(row["idInBook"])]
    path = root / "assets" / "hadith" / f"roman_{book}.json"
    if path.exists():
        raise ValueError(f"{path} already exists; review and back up before replacing.")
    dump(path, base)
    print(f"Imported {len(translations)} records to {path}")
    print("Add this asset under flutter > assets in pubspec.yaml:")
    print(f"    - assets/hadith/roman_{book}.json")
    print("Structural checks pass; semantic accuracy and rights still depend on the recorded human review.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("export", "import"))
    parser.add_argument("book", choices=BOOKS)
    parser.add_argument("file", type=Path)
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    args = parser.parse_args()
    try:
        (prepare if args.mode == "export" else import_reviewed)(args.repo, args.book, args.file)
    except (ValueError, KeyError, OSError, TypeError) as error:
        parser.exit(1, f"ERROR: {error}\n")


if __name__ == "__main__":
    main()
