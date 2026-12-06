import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import aiRoutes from './server/routes/aiRoutes.js';
import { isGeminiConfigured } from './server/ai/geminiClient.js';
import {
  CareerApiUnavailableError,
  getExternalSourceStatuses,
  getSupportedCareerRoles,
  hasOnetCredentials,
  resolveDynamicCareer,
  searchEscoOccupations,
} from './server/services/careerSources.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Clean JSON error response for malformed JSON request bodies
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && typeof err === 'object' && 'status' in err && (err as { status?: number }).status === 400) {
      if (req.path.startsWith('/api')) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
    }
    next(err);
  });

  // Health endpoint (non-sensitive service readiness booleans only)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'CareerPilot AI API',
      services: {
        geminiConfigured: isGeminiConfigured(),
        escoLiveApi: true,
        onetLiveApi: hasOnetCredentials(),
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Public career data-source provenance status & live ESCO/O*NET dynamic career API
  app.get('/api/sources/status', (_req, res) => {
    res.json(getExternalSourceStatuses());
  });

  app.get('/api/sources/esco/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const data = await searchEscoOccupations(q);
    res.json(data);
  });

  app.get('/api/careers/roles', (_req, res) => {
    res.json({ roles: getSupportedCareerRoles() });
  });

  app.get('/api/careers/resolve', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const uri = typeof req.query.uri === 'string' ? req.query.uri : undefined;
    const titleOverride = typeof req.query.title === 'string' ? req.query.title : undefined;

    try {
      const result = await resolveDynamicCareer(q, {
        uri,
        requestedTitleOverride: titleOverride,
      });

      if (!result.matched) {
        res.status(404).json(result);
        return;
      }

      res.json(result);
    } catch (err) {
      if (err instanceof CareerApiUnavailableError) {
        res.status(err.statusCode).json({
          matched: false,
          apiError: true,
          retryable: err.retryable,
          error: err.message,
        });
        return;
      }
      res.status(502).json({
        matched: false,
        apiError: true,
        retryable: true,
        error: 'Unable to retrieve career details from the ESCO/O*NET API. Please retry.',
      });
    }
  });

  // Protected Gemini AI routes (Firebase ID token verified)
  app.use('/api/ai', aiRoutes);

  // Return JSON 404 for any unmatched /api/* path rather than falling through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('*', (req, res) => {
      // Return 404 for missing static asset files rather than serving HTML
      if (/\.(js|css|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|json|txt)$/i.test(req.path)) {
        res.status(404).send('Not Found');
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CareerPilot AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CareerPilot AI server:', err);
  process.exit(1);
});
