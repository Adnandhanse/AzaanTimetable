#!/usr/bin/env python3
"""Register existing translation JSON assets without replacing pubspec.yaml."""
from pathlib import Path
import re

BOOKS = ('bukhari','muslim','abudawud','tirmidhi','nasai','ibnmajah','malik','ahmed','darimi')
ROOT = Path(__file__).resolve().parent.parent

def register(root):
    file = root / 'pubspec.yaml'
    text = file.read_bytes()
    newline = b'\r\n' if b'\r\n' in text else b'\n'
    lines = text.decode('utf-8').splitlines()
    flutter = [i for i, line in enumerate(lines) if re.fullmatch(r'flutter:\s*(?:#.*)?',line)]
    if len(flutter) != 1:
        raise ValueError('Expected exactly one top-level flutter block.')
    start = flutter[0] + 1
    end = next((i for i in range(start,len(lines)) if re.match(r'^\S',lines[i]) and not lines[i].startswith('#')),len(lines))
    anchors = [i for i in range(start,end) if re.fullmatch(r'  assets:\s*(?:#.*)?',lines[i])]
    if len(anchors) != 1:
        raise ValueError('Expected flutter.assets list; edit manually if your pubspec differs.')
    asset_start = anchors[0] + 1
    asset_end = next((i for i in range(asset_start,end) if re.match(r'^  [A-Za-z_][\w-]*:',lines[i])),end)
    existing = {m.group(1).strip().strip('"\'') for line in lines[asset_start:asset_end]
                if (m := re.match(r'^\s*-\s+([^#]+)',line))}
    paths = [f'assets/hadith/{prefix}_{book}.json' for prefix in ('urd','roman') for book in BOOKS
             if (root / f'assets/hadith/{prefix}_{book}.json').is_file()]
    if 'assets/hadith/urd_malik.json' not in paths:
        raise ValueError('Missing assets/hadith/urd_malik.json. Copy the patch first.')
    if 'assets/hadith/' in existing:
        print('Hadith folder already registered.')
        return []
    additions = [p for p in paths if p not in existing]
    if additions:
        lines[asset_start:asset_start] = ['    - ' + p for p in additions]
        suffix = newline if text.endswith((b'\r\n',b'\n')) else b''
        file.write_bytes(newline.join(line.encode('utf-8') for line in lines) + suffix)
        print('Registered: ' + ', '.join(additions))
    else:
        print('All present translations already registered.')
    return additions

if __name__ == '__main__':
    register(ROOT)
