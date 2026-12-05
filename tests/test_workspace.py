import io
import json
import os
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfWriter
from pypdf.generic import ContentStream, DictionaryObject, NameObject, TextStringObject, ArrayObject, NumberObject

from backend.main import MAX_BODY_BYTES, app
from backend.providers import Model, generate


def sample_pdf(*texts):
    writer = PdfWriter()
    for text in texts:
        page = writer.add_blank_page(width=200, height=200)
        font = DictionaryObject({NameObject('/Type'): NameObject('/Font'), NameObject('/Subtype'): NameObject('/Type1'), NameObject('/BaseFont'): NameObject('/Helvetica')})
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): font})})
        stream = ContentStream(None, writer)
        stream.operations = [([], b'BT'), ([NameObject('/F1'), NumberObject(12)], b'Tf'), (ArrayObject([TextStringObject(text)]), b'Tj'), ([], b'ET')]
        page.replace_contents(stream)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(app))

    def run_tool(self, task, file=None):
        return self.client.post('/api/run', data={'payload': json.dumps(task)}, files={'file': file} if file else None)

    def test_pdf_returns_page_references_and_does_not_reuse_previous_upload(self):
        pdf = sample_pdf('Gardening tools and seeds', 'Telescope reservations open Tuesday')
        response = self.run_tool({'tool': 'pdf', 'prompt': 'When are telescope reservations?'}, ('study.pdf', pdf, 'application/pdf'))
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['sources'][0]['page'], 2)
        self.assertIn('[p. 2]', response.json()['answer'])
        self.assertEqual(self.run_tool({'tool': 'pdf', 'prompt': 'What was in that file?'}).status_code, 422)

    def test_rejects_unreadable_uploads_and_oversized_body(self):
        bad = self.run_tool({'tool': 'pdf', 'prompt': 'test'}, ('bad.pdf', b'plain text', 'application/pdf'))
        self.assertEqual(bad.status_code, 422)
        big = self.client.post('/api/run', content=b'x' * (MAX_BODY_BYTES + 1))
        self.assertEqual(big.status_code, 413)

    def test_browser_retrieved_passages_keep_their_page_labels(self):
        payload = {'tool': 'pdf', 'prompt': 'When does it open?', 'retrieved_sources': [
            {'page': 8, 'excerpt': 'The observatory opens Thursday.'},
        ]}
        response = self.run_tool(payload)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn('[p. 8]', response.json()['answer'])
        self.assertEqual(response.json()['sources'], payload['retrieved_sources'])
        payload['retrieved_sources'][0]['page'] = 61
        self.assertEqual(self.run_tool(payload).status_code, 422)

    def test_cloud_coaching_uses_the_tool_profile_and_supplied_context(self):
        with patch.dict(os.environ, {'OPENAI_API_KEY': 'test-key'}):
            with patch('backend.main.generate', new_callable=AsyncMock, return_value='Coaching response.') as generate:
                response = self.run_tool({'tool': 'ats', 'model': 'openai', 'content': 'Built a Python tool.',
                                          'job_description': 'Python SQL', 'memory': ['Use worked examples.']})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json()['match']['score'], 50)
                _, _, instructions, messages, _ = generate.await_args.args
                self.assertIn('preserve its score', instructions)
                self.assertIn('Example answer:', instructions)
                request_data = json.loads(messages[-1][1])
                self.assertEqual(request_data['saved_notes'], ['Use worked examples.'])
                self.assertEqual(request_data['keyword_match']['score'], 50)

    def test_cross_site_pages_cannot_submit_model_requests(self):
        response = self.client.post('/api/run', headers={'Origin': 'https://example.org'}, data={
            'payload': json.dumps({'tool': 'lens', 'prompt': 'test'}),
        })
        self.assertEqual(response.status_code, 403)

    def test_ats_distinguishes_language_names(self):
        response = self.run_tool({'tool': 'ats', 'content': 'C++ developer', 'job_description': 'C++ C# Python'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['match'], {'score': 33, 'matched': ['c++'], 'missing': ['c#', 'python']})

    def test_ats_prioritizes_real_skills_and_ignores_employer_boilerplate(self):
        post = ('About the team\nWe use AWS and Azure.\nRequired qualifications:\n'
                'Python, model evaluation, and production deployments.\n'
                'Preferred qualifications: K8s.\nBenefits:\nExcel workshop.')
        response = self.run_tool({'tool': 'ats', 'content': 'Built an application in Python. Designed LLM evals.',
                                  'job_description': post})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()['match'], {
            'score': 50, 'matched': ['python', 'model evaluation'], 'missing': ['production deployment', 'kubernetes'],
        })
        unknown = self.run_tool({'tool': 'ats', 'content': 'We work as a team.', 'job_description': 'We are a team.'})
        self.assertIsNone(unknown.json()['match']['score'])

    def test_models_never_expose_keys_and_missing_model_returns_clear_error(self):
        with patch.dict(os.environ, {'OPENAI_API_KEY': 'server-only-test-key', 'GEMINI_API_KEY': '', 'GOOGLE_API_KEY': ''}):
            response = self.client.get('/api/models')
            self.assertNotIn('server-only-test-key', response.text)
            self.assertTrue(next(model for model in response.json() if model['id'] == 'openai')['available'])
            self.assertEqual(self.run_tool({'tool': 'lens', 'model': 'gemini', 'prompt': 'Explain this'}).status_code, 503)

    def test_image_is_validated(self):
        output = io.BytesIO()
        Image.new('RGB', (10, 10), color='purple').save(output, 'PNG')
        response = self.run_tool({'tool': 'lens', 'prompt': 'Describe it'}, ('diagram.png', output.getvalue(), 'image/png'))
        self.assertEqual(response.status_code, 200)
        self.assertIn('passed upload validation', response.json()['answer'])

    def test_paper_and_contest_routes_use_upstream_metadata(self):
        async def upstream(request):
            if request.url.host == 'api.crossref.org':
                self.assertEqual(request.url.params['query.bibliographic'], 'astronomy')
                return httpx.Response(200, json={'message': {'items': [{'DOI': '10.5555/demo', 'title': ['Sample paper']}]}})
            return httpx.Response(200, json={'status': 'OK', 'result': [
                {'phase': 'BEFORE', 'id': 42, 'name': 'Sample contest', 'startTimeSeconds': 1893456000, 'durationSeconds': 7200},
                {'phase': 'FINISHED', 'id': 41, 'name': 'Old contest', 'startTimeSeconds': 123, 'durationSeconds': 7200},
            ]})

        client = httpx.AsyncClient(transport=httpx.MockTransport(upstream))
        self.addCleanup(self.client.portal.call, client.aclose)
        with patch.object(app.state, 'client', client):
            papers = self.client.get('/api/papers', params={'q': 'astronomy'})
            self.assertEqual(papers.status_code, 200, papers.text)
            self.assertEqual(papers.json()[0]['doi'], '10.5555/demo')
            contests = self.client.get('/api/contests').json()
            self.assertTrue(contests['live'])
            self.assertEqual([event['name'] for event in contests['events']], ['Sample contest'])


class ProviderTests(unittest.IsolatedAsyncioTestCase):
    async def test_openai_and_gemini_accept_image_input(self):
        async def provider(request):
            body = json.loads(request.content)
            if request.url.host == 'api.openai.com':
                self.assertEqual(request.headers['Authorization'], 'Bearer test-key')
                self.assertFalse(body['store'])
                self.assertEqual(body['input'][-1]['content'][1]['type'], 'input_image')
                return httpx.Response(200, json={'output': [{'type': 'message', 'content': [{'type': 'output_text', 'text': 'OpenAI reply'}]}]})
            self.assertEqual(request.headers['x-goog-api-key'], 'test-key')
            self.assertEqual(body['contents'][-1]['parts'][1]['inline_data']['mime_type'], 'image/jpeg')
            return httpx.Response(200, json={'candidates': [{'content': {'parts': [{'text': 'private', 'thought': True}, {'text': 'Gemini reply'}]}}]})

        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as client:
            image = ('image/jpeg', b'fixture')
            messages = [('user', 'Describe the image')]
            sol = Model('openai', 'OpenAI', 'GPT Sol', 'gpt-6.2-sol', 'test-key')
            gemini = Model('gemini', 'Google', 'Gemini Flash', 'gemini-3.8-flash', 'test-key')
            self.assertEqual(await generate(client, sol, 'Summarize', messages, image), 'OpenAI reply')
            self.assertEqual(await generate(client, gemini, 'Summarize', messages, image), 'Gemini reply')
