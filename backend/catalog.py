from datetime import UTC, datetime

import httpx
from fastapi import HTTPException

PLATFORMS = [
    {'name': 'Codeforces', 'url': 'https://codeforces.com/contests'},
    {'name': 'LeetCode', 'url': 'https://leetcode.com/contest/'},
    {'name': 'CodeChef', 'url': 'https://www.codechef.com/contests'},
    {'name': 'GeeksforGeeks', 'url': 'https://www.geeksforgeeks.org/events/'},
]


async def contests(client):
    events = []
    try:
        response = await client.get('https://codeforces.com/api/contest.list', params={'gym': 'false'}, timeout=8)
        response.raise_for_status()
        payload = response.json()
        if payload.get('status') != 'OK':
            raise ValueError('Contest feed unavailable')
        upcoming = sorted(
            (item for item in payload['result'] if item['phase'] == 'BEFORE' and item.get('startTimeSeconds')),
            key=lambda item: item['startTimeSeconds'],
        )[:12]
        events = [{
            'name': item['name'],
            'starts': datetime.fromtimestamp(item['startTimeSeconds'], UTC).isoformat(),
            'duration': round(item['durationSeconds'] / 60),
            'url': f"https://codeforces.com/contest/{int(item['id'])}",
        } for item in upcoming]
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError, OverflowError, OSError):
        return {'events': [], 'platforms': PLATFORMS, 'live': False}
    return {'events': events, 'platforms': PLATFORMS, 'live': True}


async def papers(client, query):
    try:
        response = await client.get(
            'https://api.crossref.org/works',
            params={'query.bibliographic': query, 'rows': 6, 'select': 'DOI,title,published,container-title'},
            timeout=12,
        )
        response.raise_for_status()
        results = []
        for item in response.json()['message']['items']:
            titles = item.get('title') or []
            if not titles or not item.get('DOI', '').startswith('10.'):
                continue
            years = item.get('published', {}).get('date-parts', [[]])
            results.append({
                'title': titles[0],
                'venue': next(iter(item.get('container-title') or []), ''),
                'year': years[0][0] if years and years[0] else None,
                'doi': item['DOI'],
            })
        return results
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as error:
        raise HTTPException(502, 'Paper search is temporarily unavailable. Try again in a moment.') from error
