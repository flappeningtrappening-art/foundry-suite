import express from 'express';
import cors from 'cors';
import * as process from 'process';
import { callZhipu, getZhipuApiKey } from './zhipu';

/**
 * Standalone Express server for the Foundry production endpoints.
 * NOTE: The package "dev"/"start" scripts run src/index.ts (Genkit flow server
 * on PORT, default 3400 / 3101). This file is the legacy direct-bypass server
 * on port 3400; keep both entries in sync.
 */
const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT) || 3400;

console.log('--- [FOUNDRY PRODUCTION SERVER - MASTER CORE] ---');

function hasApiKey(res: express.Response): boolean {
  if (!getZhipuApiKey()) {
    res.status(503).json({ error: 'ZHIPUAI_API_KEY is not configured' });
    return false;
  }
  return true;
}

/**
 * HEALTH CHECK
 */
app.get('/health', (req, res) => res.send('OK'));

/**
 * VISUAL FORGE ENDPOINT
 */
app.post('/visualForgeFlow', async (req, res) => {
  if (!hasApiKey(res)) return;

  const { data } = req.body || {};
  if (!data || !data.neuralSeed) return res.status(400).json({ error: "Missing data.neuralSeed" });

  const basePrompt = `BASICGLITCH_SIGNAL_INPUT: "${data.neuralSeed}"\nINFUSION_PROTOCOL: ${data.infusionType}\nCreate a high-definition Tech-Noir vision description.`;

  try {
    const analysisLog = await callZhipu(basePrompt);

    // POLLINATIONS.AI INTEGRATION (Optimized)
    const cleanSubject = String(data.neuralSeed).substring(0, 100);
    const infusionBoost = data.infusionType === 'BROBOTICUS_VOID' ? 'Cyberpunk robot, obsidian glass, void background' :
                         data.infusionType === 'NEON_SURREAL' ? 'Vivid neon colors, melting digital textures' :
                         'Intricate PCB circuitry, gold fractals';

    const imagePrompt = `${cleanSubject}, ${infusionBoost}, tech-noir style, cinematic lighting, 4k, highly detailed`;
    const encodedPrompt = encodeURIComponent(imagePrompt);
    const randomSeed = Math.floor(Math.random() * 1000000);
    const generatedImageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1024&height=1024&model=flux&nologo=true&seed=${randomSeed}`;

    res.json({
      result: {
        imageUrl: generatedImageUrl,
        analysisLog: analysisLog
      }
    });
  } catch (error: any) {
    console.error("[FORGE ERROR]", error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * FOUNDRY X - VIRAL THREAD ENGINE
 */
app.post('/foundryX', async (req, res) => {
  if (!hasApiKey(res)) return;

  const { topic, samples } = req.body || {};
  if (!topic) return res.status(400).json({ error: 'Missing topic' });

  const threadPrompt = `
    ROLE: Expert Content Strategist / Tech-Noir Writer.
    TASK: Generate a 7-tweet viral Twitter thread.
    TOPIC: ${topic}
    SAMPLES: ${samples || 'Foundry Standard'}
    INSTRUCTIONS: Number each tweet (1/7, 2/7, etc). Use aggressive, high-stakes tone. Include emojis.
  `;

  try {
    const thread = await callZhipu(threadPrompt);
    res.json({ thread });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POD SEO METADATA ENGINE
 */
app.post('/podSEO', async (req, res) => {
  if (!hasApiKey(res)) return;

  const { topic } = req.body || {};
  if (!topic) return res.status(400).json({ error: 'Missing topic' });

  const podPrompt = `
    TASK: Generate POD metadata for: ${topic}
    OUTPUT JSON ONLY: {"title": "...", "tags": "...", "description": "..."}
  `;

  try {
    const text = await callZhipu(podPrompt, { temperature: 0.4 });
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("No JSON found");
    res.json(JSON.parse(jsonMatch[0].trim()));
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`SUCCESS: Master Production Server is running on http://0.0.0.0:${PORT}`);
});
