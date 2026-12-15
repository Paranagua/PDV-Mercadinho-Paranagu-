import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_CONFIG_FILE = path.join(__dirname, '.mercadinho-public-supabase.json');

interface PublicSupabaseConfig {
  url: string;
  anonKey: string;
}

let cachedConfig: PublicSupabaseConfig | null = null;

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isServiceRoleJwt(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(payloadJson) as { role?: string };
    return payload?.role === 'service_role';
  } catch {
    return false;
  }
}

function readPersistedConfig(): PublicSupabaseConfig | null {
  const envUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const envKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();

  if (
    envUrl &&
    envKey &&
    isValidHttpUrl(envUrl) &&
    !envUrl.includes('EXAMPLE') &&
    !envKey.includes('EXAMPLE') &&
    !isServiceRoleJwt(envKey)
  ) {
    return { url: envUrl, anonKey: envKey };
  }

  if (cachedConfig) {
    return cachedConfig;
  }

  try {
    if (fs.existsSync(PUBLIC_CONFIG_FILE)) {
      const raw = fs.readFileSync(PUBLIC_CONFIG_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PublicSupabaseConfig>;
      if (
        parsed.url &&
        parsed.anonKey &&
        isValidHttpUrl(parsed.url.trim()) &&
        !isServiceRoleJwt(parsed.anonKey.trim())
      ) {
        cachedConfig = { url: parsed.url.trim(), anonKey: parsed.anonKey.trim() };
        return cachedConfig;
      }
    }
  } catch {
    // ignore read errors
  }

  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/public-config', (_req, res) => {
    const cfg = readPersistedConfig();
    if (!cfg) {
      res.json({ configured: false });
      return;
    }
    res.json({
      configured: true,
      url: cfg.url,
      anonKey: cfg.anonKey,
    });
  });

  app.post('/api/public-config', (req, res) => {
    const body = req.body as Partial<PublicSupabaseConfig> | undefined;
    const url = (body?.url || '').trim();
    const anonKey = (body?.anonKey || '').trim();

    if (!url || !anonKey || !isValidHttpUrl(url)) {
      res.status(400).json({ error: 'URL ou chave pública inválida.' });
      return;
    }

    if (isServiceRoleJwt(anonKey)) {
      res.status(400).json({
        error: 'Chave service_role não é permitida. Utilize apenas a chave pública anon.',
      });
      return;
    }

    cachedConfig = { url, anonKey };
    try {
      fs.writeFileSync(PUBLIC_CONFIG_FILE, JSON.stringify(cachedConfig, null, 2), 'utf8');
    } catch {
      // fallback to memory-only if filesystem is read-only
    }

    res.json({ success: true });
  });

  app.delete('/api/public-config', (_req, res) => {
    cachedConfig = null;
    try {
      if (fs.existsSync(PUBLIC_CONFIG_FILE)) {
        fs.unlinkSync(PUBLIC_CONFIG_FILE);
      }
    } catch {
      // ignore
    }
    res.json({ success: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mercadinho Paranaguá servidor rodando na porta ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Erro ao iniciar servidor:', err);
  process.exit(1);
});
