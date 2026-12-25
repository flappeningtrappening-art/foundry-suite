/**
 * Minimal ZhipuAI client (OpenAI-compatible chat completions API).
 * Docs: https://docs.bigmodel.cn/cn/guide/develop/http/introduction
 */

export function getZhipuApiKey(): string | null {
  return process.env.ZHIPUAI_API_KEY || null;
}

export function getZhipuApiBase(): string {
  return (process.env.ZHIPUAI_API_BASE || 'https://open.bigmodel.cn/api/paas/v4/').replace(/\/+$/, '');
}

export function getZhipuModel(): string {
  return process.env.ZHIPUAI_MODEL || 'glm-4.6v-flash';
}

export type ZhipuMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export async function callZhipu(
  prompt: string,
  options: { system?: string; temperature?: number; model?: string } = {}
): Promise<string> {
  const apiKey = getZhipuApiKey();
  if (!apiKey) {
    throw new Error('ZHIPUAI_API_KEY is not configured');
  }

  const messages: ZhipuMessage[] = [];
  if (options.system) {
    messages.push({ role: 'system', content: options.system });
  }
  messages.push({ role: 'user', content: prompt });

  const response = await fetch(`${getZhipuApiBase()}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: options.model || getZhipuModel(),
      messages,
      temperature: options.temperature ?? 0.7,
      stream: false,
    }),
  });

  const result: any = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`ZhipuAI API error (${response.status}): ${JSON.stringify(result)}`);
  }

  const text = result?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('ZhipuAI returned no text');
  }
  return text;
}
