import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const PORT = 3000;

function getTeacherPin(): string {
  const envPin = process.env.TEACHER_PIN?.trim();
  return envPin && envPin.length > 0 ? envPin : 'Guru123';
}

function safePinEquals(input: string, expected: string): boolean {
  const a = Buffer.from(input, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) {
    crypto.timingSafeEqual(a, a);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

const activeTeacherTokens = new Set<string>();

function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') return null;
  return parts[1].trim() || null;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);

  // Server-side Teacher PIN verification (exam data & real-time sync run on Firebase Firestore)
  app.post('/api/teacher/login', (req, res) => {
    const body = req.body as { pin?: string };
    const pin = String(body.pin ?? '');
    if (!safePinEquals(pin, getTeacherPin())) {
      res.status(401).json({ error: 'PIN Guru salah. Silakan coba lagi.' });
      return;
    }
    const token = crypto.randomBytes(32).toString('hex');
    activeTeacherTokens.add(token);
    res.json({ token });
  });

  app.post('/api/teacher/logout', (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (token) activeTeacherTokens.delete(token);
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PSAS Ar Rohmah Bogor IIBS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
