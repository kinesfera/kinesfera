import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  handleGenerateMonthlyPlan,
  handleGenerateStory,
  handleHealth
} from './api/_lib/aiHandlers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '2mb' }));

  // Reutiliza exactamente los mismos handlers que las funciones serverless de Vercel (/api/*)
  app.all('/api/health', (req, res) => {
    void handleHealth(req, res);
  });

  app.all('/api/stories/generate', (req, res) => {
    void handleGenerateStory(req, res);
  });

  app.all('/api/marketing/monthly-plan', (req, res) => {
    void handleGenerateMonthlyPlan(req, res);
  });

  // Cualquier otra ruta /api/* inexistente responde 404 JSON (no HTML del SPA)
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: `Ruta no encontrada: ${req.method} ${req.originalUrl}`,
      code: 'API_NOT_FOUND'
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kinesfera server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal error starting Kinesfera server:', err);
  process.exit(1);
});
