import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  CLASS_VII_QUESTIONS,
  CLASS_VIII_QUESTIONS,
  DEFAULT_EXAM_CONFIGS,
} from './src/data/questions';
import type {
  ExamConfig,
  ExamQuestion,
  ExamResultPayload,
  ExamSession,
  GradeLevel,
  StudentAnswerValue,
  ViolationLog,
} from './src/types/exam';
import { evaluateExamSession, stripAnswerFields } from './src/utils/grading';

dotenv.config();

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'exam-store.json');

interface ExamStore {
  configs: Record<GradeLevel, ExamConfig>;
  questions: Record<GradeLevel, ExamQuestion[]>;
  sessions: ExamSession[];
}

function cloneDefaultStore(): ExamStore {
  return {
    configs: JSON.parse(JSON.stringify(DEFAULT_EXAM_CONFIGS)),
    questions: {
      VII: JSON.parse(JSON.stringify(CLASS_VII_QUESTIONS)),
      VIII: JSON.parse(JSON.stringify(CLASS_VIII_QUESTIONS)),
    },
    sessions: [],
  };
}

function loadStore(): ExamStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const initial = cloneDefaultStore();
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<ExamStore>;
    const defaults = cloneDefaultStore();
    return {
      configs: {
        VII: { ...defaults.configs.VII, ...(parsed.configs?.VII ?? {}) },
        VIII: { ...defaults.configs.VIII, ...(parsed.configs?.VIII ?? {}) },
      },
      questions: {
        VII: Array.isArray(parsed.questions?.VII) && parsed.questions.VII.length > 0
          ? parsed.questions.VII
          : defaults.questions.VII,
        VIII: Array.isArray(parsed.questions?.VIII) && parsed.questions.VIII.length > 0
          ? parsed.questions.VIII
          : defaults.questions.VIII,
      },
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    };
  } catch (err) {
    console.error('Failed to load exam store, initializing defaults:', err);
    return cloneDefaultStore();
  }
}

let store: ExamStore = loadStore();

function saveStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf-8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to save exam store:', err);
  }
}

function getTeacherPin(): string {
  const envPin = process.env.TEACHER_PIN?.trim();
  return envPin && envPin.length > 0 ? envPin : 'Guru123';
}

function safePinEquals(input: string, expected: string): boolean {
  const a = Buffer.from(input, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) {
    // Compare against dummy buffer to keep constant-time shape before returning false
    crypto.timingSafeEqual(a, a);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

const activeTeacherTokens = new Set<string>();

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') return null;
  return parts[1].trim() || null;
}

function requireTeacher(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const token = extractBearerToken(req.headers.authorization);
  if (!token || !activeTeacherTokens.has(token)) {
    res.status(401).json({ error: 'Sesi guru tidak valid atau sudah berakhir.' });
    return;
  }
  next();
}

function buildResultPayload(session: ExamSession): ExamResultPayload {
  const questions = store.questions[session.grade] ?? [];
  const evaluation = evaluateExamSession(session, questions);
  return {
    session: {
      ...session,
      score: evaluation.score,
      maxScore: evaluation.maxScore,
      passed: evaluation.passed,
      answeredCount: evaluation.answeredCount,
    },
    breakdown: evaluation.breakdown,
    items: evaluation.items,
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const teacherSockets = new Set<WebSocket>();
  const studentSockets = new Map<string, Set<WebSocket>>();

  function broadcastToTeachers(payload: unknown): void {
    const encoded = JSON.stringify(payload);
    for (const ws of teacherSockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encoded);
      }
    }
  }

  function sendToStudent(sessionId: string, payload: unknown): void {
    const sockets = studentSockets.get(sessionId);
    if (!sockets) return;
    const encoded = JSON.stringify(payload);
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encoded);
      }
    }
  }

  wss.on('connection', (ws) => {
    let role: 'unknown' | 'teacher' | 'student' = 'unknown';
    let boundSessionId: string | null = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          token?: string;
          sessionId?: string;
        };

        if (msg.type === 'teacher:subscribe') {
          if (msg.token && activeTeacherTokens.has(msg.token)) {
            role = 'teacher';
            teacherSockets.add(ws);
            ws.send(
              JSON.stringify({
                type: 'teacher:init',
                sessions: store.sessions,
                configs: store.configs,
              })
            );
          } else {
            ws.send(JSON.stringify({ type: 'error', message: 'Unauthorized teacher token' }));
          }
          return;
        }

        if (msg.type === 'student:subscribe' && msg.sessionId) {
          role = 'student';
          boundSessionId = msg.sessionId;
          if (!studentSockets.has(msg.sessionId)) {
            studentSockets.set(msg.sessionId, new Set());
          }
          studentSockets.get(msg.sessionId)!.add(ws);
          return;
        }

        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      if (role === 'teacher') {
        teacherSockets.delete(ws);
      }
      if (role === 'student' && boundSessionId) {
        const set = studentSockets.get(boundSessionId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            studentSockets.delete(boundSessionId);
          }
        }
      }
    });
  });

  // ---------------- Public Exam API ----------------
  app.get('/api/exam/configs', (_req, res) => {
    res.json({
      configs: store.configs,
      questionCounts: {
        VII: store.questions.VII.length,
        VIII: store.questions.VIII.length,
      },
    });
  });

  app.post('/api/exam/start', (req, res) => {
    const body = req.body as {
      studentName?: string;
      nis?: string;
      className?: string;
      grade?: GradeLevel;
    };

    const studentName = String(body.studentName ?? '').trim();
    const nis = String(body.nis ?? '').trim();
    const className = String(body.className ?? '').trim();
    const grade = body.grade;

    if (!studentName || studentName.length < 2) {
      res.status(400).json({ error: 'Nama lengkap siswa wajib diisi.' });
      return;
    }
    if (!className) {
      res.status(400).json({ error: 'Kelas/Rombel wajib dipilih.' });
      return;
    }
    if (grade !== 'VII' && grade !== 'VIII') {
      res.status(400).json({ error: 'Jenjang kelas harus VII atau VIII.' });
      return;
    }

    const config = store.configs[grade];
    if (!config.isOpen) {
      res.status(403).json({
        error: `Ujian PSAS Kelas ${grade} saat ini sedang ditutup oleh guru.`,
      });
      return;
    }

    const bank = store.questions[grade];
    if (!bank || bank.length === 0) {
      res.status(400).json({ error: `Belum ada soal tersedia untuk Kelas ${grade}.` });
      return;
    }

    const orderedQuestions = config.shuffleQuestions ? shuffleArray(bank) : [...bank];
    const questionOrder = orderedQuestions.map((q) => q.id);
    const optionOrders: Record<string, ('A' | 'B' | 'C' | 'D')[]> = {};
    for (const q of orderedQuestions) {
      if (q.options && q.options.length > 0) {
        const keys = q.options.map((o) => o.key);
        optionOrders[q.id] = config.shuffleOptions ? shuffleArray(keys) : keys;
      }
    }

    const now = new Date().toISOString();
    const newSession: ExamSession = {
      id: `EXM-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      studentName,
      nis: nis || '-',
      className,
      grade,
      status: 'in_progress',
      questionOrder,
      optionOrders,
      answers: {},
      currentQuestionIndex: 0,
      answeredCount: 0,
      totalQuestions: orderedQuestions.length,
      score: 0,
      maxScore: 100,
      passed: false,
      kkm: config.kkm,
      violations: [],
      violationCount: 0,
      startedAt: now,
      lastActiveAt: now,
      submittedAt: null,
      durationMinutes: config.durationMinutes,
      timeRemainingSec: config.durationMinutes * 60,
    };

    store.sessions.unshift(newSession);
    saveStore();
    broadcastToTeachers({ type: 'teacher:session_update', session: newSession });

    const studentQuestions = orderedQuestions.map((q) =>
      stripAnswerFields(q, optionOrders[q.id])
    );

    res.status(201).json({
      session: newSession,
      config,
      questions: studentQuestions,
    });
  });

  app.get('/api/exam/session/:id', (req, res) => {
    const session = store.sessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
      return;
    }

    const config = store.configs[session.grade];
    if (session.status !== 'in_progress') {
      res.json({
        session,
        config,
        result: buildResultPayload(session),
      });
      return;
    }

    const qMap = new Map(store.questions[session.grade].map((q) => [q.id, q]));
    const studentQuestions = session.questionOrder
      .map((qid) => qMap.get(qid))
      .filter((q): q is ExamQuestion => Boolean(q))
      .map((q) => stripAnswerFields(q, session.optionOrders[q.id]));

    res.json({
      session,
      config,
      questions: studentQuestions,
    });
  });

  app.post('/api/exam/session/:id/answer', (req, res) => {
    const session = store.sessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
      return;
    }
    if (session.status !== 'in_progress') {
      res.status(409).json({
        error: 'Ujian sudah berakhir.',
        status: session.status,
      });
      return;
    }

    const body = req.body as {
      questionId?: string;
      answer?: StudentAnswerValue;
      currentQuestionIndex?: number;
      timeRemainingSec?: number;
    };

    if (body.questionId && session.questionOrder.includes(body.questionId)) {
      if (body.answer === undefined || body.answer === null) {
        delete session.answers[body.questionId];
      } else {
        session.answers[body.questionId] = body.answer;
      }
    }

    if (typeof body.currentQuestionIndex === 'number' && body.currentQuestionIndex >= 0) {
      session.currentQuestionIndex = Math.min(
        body.currentQuestionIndex,
        Math.max(0, session.totalQuestions - 1)
      );
    }

    if (typeof body.timeRemainingSec === 'number' && body.timeRemainingSec >= 0) {
      session.timeRemainingSec = Math.floor(body.timeRemainingSec);
    }

    const evalResult = evaluateExamSession(session, store.questions[session.grade]);
    session.score = evalResult.score;
    session.passed = evalResult.passed;
    session.answeredCount = evalResult.answeredCount;
    session.lastActiveAt = new Date().toISOString();

    saveStore();
    broadcastToTeachers({ type: 'teacher:session_update', session });

    res.json({
      ok: true,
      answeredCount: session.answeredCount,
      currentQuestionIndex: session.currentQuestionIndex,
    });
  });

  app.post('/api/exam/session/:id/violation', (req, res) => {
    const session = store.sessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
      return;
    }
    if (session.status !== 'in_progress') {
      res.json({
        session,
        terminated: session.status === 'terminated_violation',
        result: buildResultPayload(session),
      });
      return;
    }

    const body = req.body as {
      type?: ViolationLog['type'];
      message?: string;
      timeRemainingSec?: number;
    };

    const config = store.configs[session.grade];
    const maxViolations = config.maxViolations || 3;

    const nextCount = session.violationCount + 1;
    const violation: ViolationLog = {
      count: nextCount,
      type: body.type ?? 'tab_switch',
      message: String(body.message ?? 'Terdeteksi pelanggaran integritas ujian.'),
      timestamp: new Date().toISOString(),
    };

    session.violations.push(violation);
    session.violationCount = nextCount;
    session.lastActiveAt = violation.timestamp;

    if (typeof body.timeRemainingSec === 'number' && body.timeRemainingSec >= 0) {
      session.timeRemainingSec = Math.floor(body.timeRemainingSec);
    }

    const evalResult = evaluateExamSession(session, store.questions[session.grade]);
    session.score = evalResult.score;
    session.passed = evalResult.passed;
    session.answeredCount = evalResult.answeredCount;

    let terminated = false;
    if (nextCount >= maxViolations) {
      terminated = true;
      session.status = 'terminated_violation';
      session.submittedAt = violation.timestamp;
      session.terminationReason = `Ujian dihentikan otomatis karena telah mencapai ${maxViolations}x pelanggaran integritas (${violation.message}).`;
    }

    saveStore();
    broadcastToTeachers({ type: 'teacher:violation', session, violation });
    broadcastToTeachers({ type: 'teacher:session_update', session });

    if (terminated) {
      res.json({
        session,
        terminated: true,
        result: buildResultPayload(session),
      });
      return;
    }

    res.json({
      session,
      terminated: false,
      violation,
    });
  });

  app.post('/api/exam/session/:id/submit', (req, res) => {
    const session = store.sessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
      return;
    }

    const body = req.body as { timeRemainingSec?: number };
    if (session.status === 'in_progress') {
      if (typeof body?.timeRemainingSec === 'number' && body.timeRemainingSec >= 0) {
        session.timeRemainingSec = Math.floor(body.timeRemainingSec);
      }
      const evalResult = evaluateExamSession(session, store.questions[session.grade]);
      session.score = evalResult.score;
      session.passed = evalResult.passed;
      session.answeredCount = evalResult.answeredCount;
      session.status = 'submitted';
      session.submittedAt = new Date().toISOString();
      session.lastActiveAt = session.submittedAt;
      saveStore();
      broadcastToTeachers({ type: 'teacher:session_update', session });
    }

    res.json(buildResultPayload(session));
  });

  app.get('/api/exam/session/:id/result', (req, res) => {
    const session = store.sessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
      return;
    }
    if (session.status === 'in_progress') {
      res.status(403).json({ error: 'Hasil dan pembahasan hanya tersedia setelah ujian selesai.' });
      return;
    }
    res.json(buildResultPayload(session));
  });

  // ---------------- Teacher Auth & Dashboard API ----------------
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

  app.post('/api/teacher/logout', requireTeacher, (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (token) activeTeacherTokens.delete(token);
    res.json({ ok: true });
  });

  app.get('/api/teacher/overview', requireTeacher, (_req, res) => {
    res.json({
      configs: store.configs,
      questions: store.questions,
      sessions: store.sessions,
    });
  });

  app.put('/api/teacher/config/:grade', requireTeacher, (req, res) => {
    const grade = req.params.grade as GradeLevel;
    if (grade !== 'VII' && grade !== 'VIII') {
      res.status(400).json({ error: 'Jenjang tidak valid.' });
      return;
    }

    const patch = req.body as Partial<ExamConfig>;
    const current = store.configs[grade];
    store.configs[grade] = {
      ...current,
      durationMinutes:
        typeof patch.durationMinutes === 'number' && patch.durationMinutes >= 5 && patch.durationMinutes <= 240
          ? Math.floor(patch.durationMinutes)
          : current.durationMinutes,
      kkm:
        typeof patch.kkm === 'number' && patch.kkm >= 0 && patch.kkm <= 100
          ? Math.floor(patch.kkm)
          : current.kkm,
      shuffleQuestions:
        typeof patch.shuffleQuestions === 'boolean'
          ? patch.shuffleQuestions
          : current.shuffleQuestions,
      shuffleOptions:
        typeof patch.shuffleOptions === 'boolean'
          ? patch.shuffleOptions
          : current.shuffleOptions,
      isOpen: typeof patch.isOpen === 'boolean' ? patch.isOpen : current.isOpen,
      maxViolations:
        typeof patch.maxViolations === 'number' && patch.maxViolations >= 1 && patch.maxViolations <= 10
          ? Math.floor(patch.maxViolations)
          : current.maxViolations,
    };

    saveStore();
    broadcastToTeachers({ type: 'teacher:config_update', configs: store.configs });
    res.json({ config: store.configs[grade] });
  });

  app.post('/api/teacher/questions/:grade', requireTeacher, (req, res) => {
    const grade = req.params.grade as GradeLevel;
    if (grade !== 'VII' && grade !== 'VIII') {
      res.status(400).json({ error: 'Jenjang tidak valid.' });
      return;
    }

    const payload = req.body as Partial<ExamQuestion>;
    if (!payload.prompt || !payload.type || !payload.section || payload.correctAnswer === undefined) {
      res.status(400).json({ error: 'Data soal belum lengkap.' });
      return;
    }

    const list = store.questions[grade];
    const nextNumber = list.length + 1;
    const newQ: ExamQuestion = {
      id: `${grade}-${Date.now().toString(36).toUpperCase()}`,
      grade,
      number: nextNumber,
      section: payload.section,
      type: payload.type,
      prompt: String(payload.prompt).trim(),
      subPrompt: payload.subPrompt?.trim() || undefined,
      table: payload.table,
      codeBlock: payload.codeBlock,
      extraNote: payload.extraNote,
      diagramId: payload.diagramId,
      diagramCaption: payload.diagramCaption,
      options: payload.options,
      trueFalseLabels: payload.trueFalseLabels,
      correctAnswer: payload.correctAnswer,
      acceptedAnswers: payload.acceptedAnswers,
      points: typeof payload.points === 'number' && payload.points > 0 ? payload.points : 2,
      topic: String(payload.topic ?? 'Informatika').trim(),
      explanation: String(payload.explanation ?? 'Pembahasan belum ditambahkan.').trim(),
    };

    list.push(newQ);
    saveStore();
    res.status(201).json({ question: newQ, questions: list });
  });

  app.put('/api/teacher/questions/:grade/:questionId', requireTeacher, (req, res) => {
    const grade = req.params.grade as GradeLevel;
    const { questionId } = req.params;
    if (grade !== 'VII' && grade !== 'VIII') {
      res.status(400).json({ error: 'Jenjang tidak valid.' });
      return;
    }

    const list = store.questions[grade];
    const idx = list.findIndex((q) => q.id === questionId);
    if (idx === -1) {
      res.status(404).json({ error: 'Soal tidak ditemukan.' });
      return;
    }

    const patch = req.body as Partial<ExamQuestion>;
    list[idx] = {
      ...list[idx],
      ...patch,
      id: list[idx].id,
      grade,
    };

    saveStore();
    res.json({ question: list[idx], questions: list });
  });

  app.delete('/api/teacher/questions/:grade/:questionId', requireTeacher, (req, res) => {
    const grade = req.params.grade as GradeLevel;
    const { questionId } = req.params;
    if (grade !== 'VII' && grade !== 'VIII') {
      res.status(400).json({ error: 'Jenjang tidak valid.' });
      return;
    }

    const filtered = store.questions[grade].filter((q) => q.id !== questionId);
    store.questions[grade] = filtered.map((q, i) => ({ ...q, number: i + 1 }));
    saveStore();
    res.json({ questions: store.questions[grade] });
  });

  app.post('/api/teacher/questions/:grade/reset', requireTeacher, (req, res) => {
    const grade = req.params.grade as GradeLevel;
    if (grade !== 'VII' && grade !== 'VIII') {
      res.status(400).json({ error: 'Jenjang tidak valid.' });
      return;
    }

    const source = grade === 'VII' ? CLASS_VII_QUESTIONS : CLASS_VIII_QUESTIONS;
    store.questions[grade] = JSON.parse(JSON.stringify(source));
    saveStore();
    res.json({ questions: store.questions[grade] });
  });

  app.post('/api/teacher/session/:id/force-submit', requireTeacher, (req, res) => {
    const session = store.sessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }

    if (session.status === 'in_progress') {
      const evalResult = evaluateExamSession(session, store.questions[session.grade]);
      session.score = evalResult.score;
      session.passed = evalResult.passed;
      session.answeredCount = evalResult.answeredCount;
      session.status = 'submitted';
      session.submittedAt = new Date().toISOString();
      session.lastActiveAt = session.submittedAt;
      session.terminationReason = 'Ujian diakhiri oleh guru pengawas.';
      saveStore();

      const result = buildResultPayload(session);
      sendToStudent(session.id, { type: 'session:force_ended', result });
      broadcastToTeachers({ type: 'teacher:session_update', session });
    }

    res.json({ session });
  });

  app.delete('/api/teacher/session/:id', requireTeacher, (req, res) => {
    const idx = store.sessions.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    const [removed] = store.sessions.splice(idx, 1);
    saveStore();
    broadcastToTeachers({ type: 'teacher:session_deleted', sessionId: removed.id });
    res.json({ ok: true });
  });

  app.get('/api/teacher/session/:id/result', requireTeacher, (req, res) => {
    const session = store.sessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    res.json(buildResultPayload(session));
  });

  // ---------------- Vite / Static Serving ----------------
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
