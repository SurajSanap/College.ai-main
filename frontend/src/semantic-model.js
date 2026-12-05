import { pipeline } from '@huggingface/transformers';

export async function createEncoder(options = {}) {
  const encode = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
    dtype: 'q8', revision: '751bff37182d3f1213fa05d7196b954e230abad9', ...options,
  });
  return async (texts) => {
    const vectors = [];
    for (let index = 0; index < texts.length; index += 8) {
      const batch = await encode(texts.slice(index, index + 8), { pooling: 'mean', normalize: true });
      vectors.push(...batch.tolist());
    }
    return vectors;
  };
}
