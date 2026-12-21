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

  // CORS middleware for mobile devices, public screens, and cross-origin communication
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.header('Access-Control-Allow-Origin', origin);
      res.header('Access-Control-Allow-Credentials', 'true');
    } else {
      res.header('Access-Control-Allow-Origin', '*');
    }
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    res.header('Permissions-Policy', 'bluetooth=(self), microphone=(self), camera=(self)');
    if (req.method === 'OPTIONS') {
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
      let currentHostUrl = host ? `${protocol}://${host}` : (process.env.APP_URL || '');
      const isLocalHost = !currentHostUrl || /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.)/i.test(currentHostUrl);
      const { db } = await import('./src/server/db.ts');
      const { getActiveTunnelUrl, normalizeShareableUrl, buildMobileUrl } = await import('./src/server/routes.ts');
      const { DEFAULT_PUBLIC_BASE_URL, QR_DARK_COLOR, QR_LIGHT_COLOR } = await import('./src/utils/url.ts');
      const settings = db.getSettings();
      const customUrl = normalizeShareableUrl(settings?.customQrUrl || '');
      const baseUrl = customUrl || DEFAULT_PUBLIC_BASE_URL || getActiveTunnelUrl() || normalizeShareableUrl(currentHostUrl);
      const targetUrl = buildMobileUrl(baseUrl, 'KARAOKE50');
      const QRCodeModule = await import('qrcode');
      const qr = QRCodeModule.default || QRCodeModule;
      const qrBuf = await qr.toBuffer(targetUrl, {
        width: 540,
        margin: 4,
        errorCorrectionLevel: 'L',
        color: { dark: QR_DARK_COLOR, light: QR_LIGHT_COLOR }
      });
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
        port: PORT,
        allowedHosts: true
      },
      appType: 'spa'
    });

    app.use(vite.middlewares);
  } else {
    // Production mode
    const distPath = path.resolve(__dirname, 'dist');
    app.use('/assets', express.static(path.resolve(distPath, 'assets'), {
      maxAge: '1y',
      immutable: true
    }));
    app.use(express.static(distPath, {
      maxAge: 0
    }));

    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🎤 KARAOKÊ 5.0 Server running on http://0.0.0.0:${PORT}`);
    startPublicTunnel(PORT);
  });
}

async function startPublicTunnel(port: number) {
  try {
    const { setActiveTunnelUrl } = await import('./src/server/routes.ts');
    const localtunnelMod = await import('localtunnel');
    const localtunnel = localtunnelMod.default || localtunnelMod;
    
    const tunnelPromise = localtunnel({ port });
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Tunnel timeout')), 5000));
    const tunnel: any = await Promise.race([tunnelPromise, timeoutPromise]).catch(() => null);

    if (tunnel && tunnel.url) {
      setActiveTunnelUrl(tunnel.url);
      console.log(`🌐 Public Guest Tunnel active (No Google login required): ${tunnel.url}`);
      tunnel.on('close', () => {
        setActiveTunnelUrl('');
      });
      tunnel.on('error', (err: any) => {
        console.warn('Localtunnel event:', err?.message || err);
      });
    }
  } catch (err: any) {
    console.warn('Localtunnel could not be initialized:', err?.message || err);
  }
}

startServer().catch((err) => {
  console.error('Fatal error starting server:', err);
  process.exit(1);
});
