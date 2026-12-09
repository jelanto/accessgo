"""Regenerate the main planner's stop dropdown from the bundled Chennai GTFS ZIP."""
import csv
import io
import json
from pathlib import Path
from zipfile import ZipFile
root = Path(__file__).resolve().parent.parent
with ZipFile(root / 'backend/data/chennai_gtfs.zip') as archive:
    with archive.open('stops.txt') as stream:
        rows = list(csv.DictReader(io.TextIOWrapper(stream, encoding='utf-8-sig')))
records = [{'id': row['stop_id'], 'name': row['stop_name']} for row in rows if row['stop_id'] and row['stop_name']]
if len({r['id'] for r in records}) != len(records):
    raise ValueError('Duplicate GTFS stop IDs')
(root / 'frontend/src/data/chennaiStops.json').write_text(json.dumps(records, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
print(f'Indexed {len(records)} stops')
