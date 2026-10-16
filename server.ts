import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { apiRouter } from './src/server/routes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // CORS middleware for mobile devices and multi-screen communication
  app.use((_req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    if (_req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  // Serve static public files (QR codes, icons, images)
  const publicDir = path.resolve(__dirname, 'public');
  app.use(express.static(publicDir));

  // Explicit dynamic QR code image route
  app.get(['/qrcode_facil.png', '/QRCode_Facil.png'], async (req, res) => {
    try {
      const forwardedHost = req.get('x-forwarded-host');
      const host = forwardedHost || req.get('host') || '';
      const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
      let currentHostUrl = host ? `${protocol}://${host}` : (process.env.APP_URL || 'https://ais-pre-zpcx6oattcp7qmjuiacmzl-855002600123.us-east1.run.app');
      // Automatically convert internal developer domain to public shared domain for external phones
      if (currentHostUrl.includes('ais-dev-')) {
        currentHostUrl = currentHostUrl.replace('ais-dev-', 'ais-pre-');
      }
      const { db } = await import('./src/server/db.ts');
      const settings = db.getSettings();
      let customUrl = settings?.customQrUrl?.trim();
      if (customUrl && customUrl.includes('ais-dev-')) {
        customUrl = customUrl.replace('ais-dev-', 'ais-pre-');
      }
      const baseUrl = customUrl || currentHostUrl;
      const targetUrl = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}mode=mobile&session=KARAOKE50`;
      const QRCodeModule = await import('qrcode');
      const qr = QRCodeModule.default || QRCodeModule;
      const qrBuf = await qr.toBuffer(targetUrl, { width: 450, margin: 2 });
      res.type('image/png').send(qrBuf);
    } catch {
      res.type('image/png').sendFile(path.resolve(publicDir, 'qrcode_facil.png'));
    }
  });

  // API router
  app.use('/api', apiRouter);

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    // Development mode with Vite middleware
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT
      },
      appType: 'spa'
    });

    app.use(vite.middlewares);
  } else {
    // Production mode
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));

    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🎤 KARAOKÊ 5.0 Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal error starting server:', err);
  process.exit(1);
});
