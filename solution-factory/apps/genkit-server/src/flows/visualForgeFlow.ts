import { z } from 'genkit';
import { ai } from '../genkit';
import { callZhipu } from '../zhipu';

/**
 * BASICGLITCH NEURAL FORGE FLOW (V3 - DIRECT BYPASS)
 * ==========================================
 * Bypasses broken Genkit 1.x registry to call ZhipuAI directly.
 * ==========================================
 */

export const visualForgeFlow = ai.defineFlow(
  {
    name: 'visualForgeFlow',
    inputSchema: z.object({
      neuralSeed: z.string(),
      infusionType: z.enum(['PCB_FRACTAL', 'NEON_SURREAL', 'BROBOTICUS_VOID']).default('NEON_SURREAL'),
    }),
    outputSchema: z.object({
      imageUrl: z.string(),
      analysisLog: z.string(),
    }),
  },
  async (input) => {
    const protocol = {
      PCB_FRACTAL: "Intricate gold and cyan PCB traces, micro-circuitry fractals, motherboard architecture.",
      NEON_SURREAL: "Vivid neon saturation, melting digital structures, high-contrast cyan/magenta palette, ethereal digital decay.",
      BROBOTICUS_VOID: "Cyberpunk robot character, soul-infused machinery, wireframe halo, deep black void background with glowing embers."
    };

    const basePrompt = `BASICGLITCH_SIGNAL_INPUT: "${input.neuralSeed}"
    INFUSION_PROTOCOL: ${protocol[input.infusionType]}
    Final Image Directive: Create a high-definition Tech-Noir vision.`;

    // Build a real Pollinations image URL from the seed and infusion protocol
    const infusionBoost = input.infusionType === 'BROBOTICUS_VOID'
      ? 'Cyberpunk robot, obsidian glass, void background'
      : input.infusionType === 'NEON_SURREAL'
        ? 'Vivid neon colors, melting digital textures'
        : 'Intricate PCB circuitry, gold fractals';
    const imagePrompt = `${input.neuralSeed.substring(0, 100)}, ${infusionBoost}, tech-noir style, cinematic lighting, 4k, highly detailed`;
    const randomSeed = Math.floor(Math.random() * 1000000);
    const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(imagePrompt)}?width=1024&height=1024&model=flux&nologo=true&seed=${randomSeed}`;

    try {
      const generatedText = await callZhipu(basePrompt);

      return {
        imageUrl,
        analysisLog: generatedText,
      };
    } catch (error: any) {
      console.error("FORGE REQUEST FAILED:", error);
      throw error;
    }
  }
);
