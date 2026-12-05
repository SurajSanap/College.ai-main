import base64
import os
from dataclasses import dataclass

import httpx
from fastapi import HTTPException


@dataclass(frozen=True)
class Model:
    id: str
    provider: str
    name: str
    model: str
    key: str = ''


def models():
    gemini_key = os.getenv('GEMINI_API_KEY') or os.getenv('GOOGLE_API_KEY', '')
    openai_key = os.getenv('OPENAI_API_KEY', '')
    return {
        'demo': Model('demo', 'College.ai', 'Demo mode', 'demo'),
        'gemini': Model('gemini', 'Google', 'Gemini Flash', os.getenv('GEMINI_MODEL', 'gemini-3.8-flash'), gemini_key),
        'openai': Model('openai', 'OpenAI', 'GPT Sol', os.getenv('OPENAI_MODEL', 'gpt-6.2-sol'), openai_key),
        'reasoning': Model('reasoning', 'OpenAI', 'GPT Astra', os.getenv('OPENAI_REASONING_MODEL', 'gpt-6.2-astra'), openai_key),
    }


def selected_model(model_id):
    model = models().get(model_id)
    if model is None:
        raise HTTPException(422, 'Select a model from the list.')
    if model.id != 'demo' and not model.key:
        raise HTTPException(503, f'{model.name} needs a server API key. Select Demo mode to try the workflow.')
    return model


async def generate(client, model, instructions, messages, image=None):
    encoded = base64.b64encode(image[1]).decode('ascii') if image else None
    try:
        if model.provider == 'Google':
            contents = [
                {'role': 'model' if role == 'assistant' else 'user', 'parts': [{'text': content}]}
                for role, content in messages
            ]
            if image:
                contents[-1]['parts'].append({'inline_data': {'mime_type': image[0], 'data': encoded}})
            response = await client.post(
                f'https://generativelanguage.googleapis.com/v1beta/models/{model.model}:generateContent',
                headers={'x-goog-api-key': model.key},
                json={
                    'system_instruction': {'parts': [{'text': instructions}]},
                    'contents': contents,
                    'generationConfig': {'maxOutputTokens': 4096, 'thinkingConfig': {'thinkingLevel': 'LOW'}},
                },
            )
            response.raise_for_status()
            candidates = response.json().get('candidates', [])
            parts = candidates[0].get('content', {}).get('parts', []) if candidates else []
            text = '\n'.join(part.get('text', '') for part in parts if not part.get('thought'))
        else:
            inputs = [{'role': role, 'content': content} for role, content in messages]
            if image:
                inputs[-1]['content'] = [
                    {'type': 'input_text', 'text': messages[-1][1]},
                    {'type': 'input_image', 'image_url': f'data:{image[0]};base64,{encoded}', 'detail': 'auto'},
                ]
            response = await client.post(
                'https://api.openai.com/v1/responses',
                headers={'Authorization': f'Bearer {model.key}'},
                json={
                    'model': model.model,
                    'instructions': instructions,
                    'input': inputs,
                    'max_output_tokens': 4096,
                    'reasoning': {'effort': 'medium' if model.id == 'reasoning' else 'low'},
                    'store': False,
                },
            )
            response.raise_for_status()
            text = '\n'.join(
                part['text'] for item in response.json().get('output', []) if item.get('type') == 'message'
                for part in item.get('content', []) if part.get('type') == 'output_text'
            )
    except httpx.TimeoutException as error:
        raise HTTPException(504, 'The model took too long to respond. Try a shorter request or a different model.') from error
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 429:
            raise HTTPException(429, 'The provider rate limit was reached. Try again later or select another model.') from error
        raise HTTPException(502, 'The provider could not process this request. Check model access and server configuration.') from error
    except (httpx.RequestError, ValueError, TypeError, KeyError, AttributeError) as error:
        raise HTTPException(502, 'The model provider is temporarily unavailable.') from error
    if not text.strip():
        raise HTTPException(502, 'The provider returned no answer. Try a more specific prompt.')
    return text.strip()
