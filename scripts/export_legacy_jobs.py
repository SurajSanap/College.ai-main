"""Export one legacy user's applications to the browser tracker import format."""

import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database', type=Path, default=Path('jobs.db'))
    parser.add_argument('--email', required=True)
    parser.add_argument('--output', type=Path, default=Path('legacy-jobs.json'))
    args = parser.parse_args()
    try:
        uri = args.database.resolve().as_uri() + '?mode=ro'
        with closing(sqlite3.connect(uri, uri=True)) as connection:
            rows = connection.execute(
                'SELECT company, job_link, status FROM jobs WHERE email = ? ORDER BY application_id DESC',
                (args.email,),
            ).fetchall()
        jobs = [{'company': company, 'title': 'Legacy application', 'url': url, 'status': status} for company, url, status in rows]
        with args.output.open('x', encoding='utf-8') as output:
            json.dump(jobs, output, ensure_ascii=False, indent=2)
    except (OSError, sqlite3.Error) as error:
        parser.exit(1, f'Could not export applications: {error}\n')
    print(f'Exported {len(jobs)} applications to {args.output}.')


if __name__ == '__main__':
    main()
