// Side-effect imports register each flow in the Genkit registry.
// Keep them as bare imports (or use the imported values): TypeScript removes
// unused named imports, and the flows would then never be registered.
import './flows/threadGeneratorFlow';
import './flows/realEstateFlow';
import './flows/coldEmailFlow';
import './flows/visualForgeFlow';
import { ai } from './genkit';
import { ReflectionServer } from 'genkit';

console.log('--- [GENKIT 1.x PRODUCTION SERVER] ---');

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

// PORT is set to 3101 by package.json and polled by foundry.sh. Fall back to
// the legacy 3400 port only when PORT is not provided.
const PORT = Number(process.env.PORT) || 3400;

async function startServer() {
  try {
    console.log(`Using ZhipuAI API Key: ${process.env.ZHIPUAI_API_KEY ? 'FOUND' : 'MISSING'}`);

    // Formal 1.x server initialization
    const server = new ReflectionServer(ai.registry, {
      port: PORT,
    });

    await server.start();

    console.log(`SUCCESS: Genkit 1.x Flow Server is running on port ${PORT}.`);
    console.log(`Flows available at POST /api/runAction (keys /flow/<flowName>).`);
  } catch (error) {
    console.error('CRITICAL ERROR during Flow Server startup:', error);
    process.exit(1);
  }
}

startServer();

// Persist
setInterval(() => {}, 60000);
