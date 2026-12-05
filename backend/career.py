import json
import math
import re
import unicodedata
from pathlib import Path

CATALOG = json.loads((Path(__file__).resolve().parents[1] / 'frontend/src/career-skills.json').read_text(encoding='utf-8'))


def normalize(text):
    text = unicodedata.normalize('NFKC', text).lower()
    text = re.sub(r'[^a-z0-9+#.]+', ' ', text)
    return ' '.join(re.sub(r'\.(?= |$)', ' ', text).split())


PHRASES = {
    label.lower(): tuple(dict.fromkeys(f' {normalize(alias)} ' for alias in [label, *aliases]))
    for label, aliases in CATALOG['skills'].items()
}
PRIORITIES = {
    normalize(heading): priority
    for priority, section in enumerate(('skip', 'role', 'preferred', 'required'))
    for heading in CATALOG['headings'][section]
}


def skills_in(text):
    canonical = f' {normalize(text)} '
    found = []
    for name, aliases in PHRASES.items():
        positions = [position for alias in aliases if (position := canonical.find(alias)) >= 0]
        if positions and (name != 'go' or re.search(r'\b(?:Go|GO|[Gg]olang)\b', text)):
            found.append((min(positions), name))
    return [name for _, name in sorted(found, key=lambda item: item[0])]


def match_resume(resume, description):
    selected = {}
    priority = 1
    for line in description.splitlines():
        heading, _, remainder = line.partition(':')
        section = PRIORITIES.get(normalize(heading))
        if section is not None:
            priority = section
        if priority:
            for skill in skills_in(line if section is None else remainder):
                selected[skill] = max(priority, selected.get(skill, 0))

    wanted = sorted(selected, key=selected.get, reverse=True)[:30]
    actual = set(skills_in(resume))
    matched = [skill for skill in wanted if skill in actual]
    return {
        'score': math.floor(100 * len(matched) / len(wanted) + 0.5) if wanted else None,
        'matched': matched,
        'missing': [skill for skill in wanted if skill not in actual],
    }
