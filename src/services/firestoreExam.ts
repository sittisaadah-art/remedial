import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  CLASS_VII_QUESTIONS,
  CLASS_VIII_QUESTIONS,
  DEFAULT_EXAM_CONFIGS,
} from '../data/questions';
import { auth, db, handleFirestoreError, OperationType, PRIMARY_ADMIN_EMAIL } from '../firebase';
import type {
  AnswerKeyItem,
  ExamAnswerKeyBundle,
  ExamConfig,
  ExamQuestion,
  ExamResultPayload,
  ExamSession,
  GradeLevel,
  QuestionTable,
  StudentAnswerValue,
  StudentQuestion,
  ViolationLog,
} from '../types/exam';
import { evaluateExamSession, stripAnswerFields } from '../utils/grading';

export interface AdminUserRecord {
  uid: string;
  email: string;
  addedAt?: unknown;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

function serializeTableForFirestore(
  table?: QuestionTable
): { title: string; headers: string[]; rows: { cells: string[] }[] } | undefined {
  if (!table) return undefined;
  return {
    title: table.title,
    headers: [...table.headers],
    rows: table.rows.map((row) => ({ cells: [...row] })),
  };
}

function deserializeTableFromFirestore(raw: unknown): QuestionTable | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const t = raw as {
    title?: string;
    headers?: string[];
    rows?: Array<string[] | { cells?: string[] }>;
  };
  if (!t.title || !Array.isArray(t.headers) || !Array.isArray(t.rows)) return undefined;
  return {
    title: t.title,
    headers: t.headers,
    rows: t.rows.map((r) => (Array.isArray(r) ? r : Array.isArray(r?.cells) ? r.cells : [])),
  };
}

function toPublicQuestionDoc(q: ExamQuestion): Record<string, unknown> {
  return stripUndefined({
    id: q.id,
    grade: q.grade,
    number: Math.trunc(q.number),
    section: q.section,
    type: q.type,
    prompt: q.prompt.slice(0, 3000),
    subPrompt: q.subPrompt ? q.subPrompt.slice(0, 2000) : undefined,
    table: serializeTableForFirestore(q.table),
    codeBlock: q.codeBlock ? { ...q.codeBlock } : undefined,
    extraNote: q.extraNote ? q.extraNote.slice(0, 1500) : undefined,
    diagramId: q.diagramId ? q.diagramId.slice(0, 64) : undefined,
    diagramCaption: q.diagramCaption ? q.diagramCaption.slice(0, 200) : undefined,
    options: q.options ? q.options.map((o) => ({ key: o.key, text: o.text })) : undefined,
    trueFalseLabels: q.trueFalseLabels ? [...q.trueFalseLabels] : undefined,
    points: q.points,
    topic: q.topic.slice(0, 120),
    updatedAt: serverTimestamp(),
  });
}

function fromPublicQuestionDoc(data: Record<string, unknown>): StudentQuestion {
  return {
    id: String(data.id),
    grade: data.grade as GradeLevel,
    number: Number(data.number),
    section: data.section as StudentQuestion['section'],
    type: data.type as StudentQuestion['type'],
    prompt: String(data.prompt ?? ''),
    subPrompt: typeof data.subPrompt === 'string' ? data.subPrompt : undefined,
    table: deserializeTableFromFirestore(data.table),
    codeBlock:
      data.codeBlock && typeof data.codeBlock === 'object'
        ? (data.codeBlock as StudentQuestion['codeBlock'])
        : undefined,
    extraNote: typeof data.extraNote === 'string' ? data.extraNote : undefined,
    diagramId: typeof data.diagramId === 'string' ? (data.diagramId as StudentQuestion['diagramId']) : undefined,
    diagramCaption: typeof data.diagramCaption === 'string' ? data.diagramCaption : undefined,
    options: Array.isArray(data.options)
      ? (data.options as StudentQuestion['options'])
      : undefined,
    trueFalseLabels: Array.isArray(data.trueFalseLabels)
      ? (data.trueFalseLabels as [string, string])
      : undefined,
    points: Number(data.points ?? 2),
    topic: String(data.topic ?? 'Informatika'),
  };
}

function buildAnswerKeyMap(questions: ExamQuestion[]): Record<string, AnswerKeyItem> {
  const items: Record<string, AnswerKeyItem> = {};
  for (const q of questions) {
    items[q.id] = stripUndefined({
      correctAnswer: q.correctAnswer,
      acceptedAnswers: q.acceptedAnswers,
      points: q.points,
      explanation: q.explanation,
      section: q.section,
      type: q.type,
    }) as unknown as AnswerKeyItem;
  }
  return items;
}

export function mergePublicAndKeyQuestions(
  publicQuestions: StudentQuestion[],
  bundle?: ExamAnswerKeyBundle | null,
  fallbackQuestions?: ExamQuestion[]
): ExamQuestion[] {
  const fallbackMap = new Map((fallbackQuestions ?? []).map((q) => [q.id, q]));
  return [...publicQuestions]
    .sort((a, b) => a.number - b.number)
    .map((pq) => {
      const keyItem = bundle?.items?.[pq.id];
      const fb = fallbackMap.get(pq.id);
      return {
        ...pq,
        correctAnswer: keyItem?.correctAnswer ?? fb?.correctAnswer ?? '',
        acceptedAnswers: keyItem?.acceptedAnswers ?? fb?.acceptedAnswers,
        explanation:
          keyItem?.explanation ?? fb?.explanation ?? 'Pembahasan belum tersedia.',
      };
    });
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function checkIsAdmin(uid: string, email?: string | null): Promise<boolean> {
  if (email && email.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const adminPath = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminPath);
  }
}

export async function ensureFirestoreSeeded(): Promise<void> {
  try {
    const [cfg7Snap, cfg8Snap, key7Snap, key8Snap, qSnap] = await Promise.all([
      getDoc(doc(db, 'exam_configs', 'VII')),
      getDoc(doc(db, 'exam_configs', 'VIII')),
      getDoc(doc(db, 'exam_answer_keys', 'VII')),
      getDoc(doc(db, 'exam_answer_keys', 'VIII')),
      getDocs(collection(db, 'exam_questions_public')),
    ]);

    const batch = writeBatch(db);
    let hasWrites = false;

    if (!cfg7Snap.exists()) {
      batch.set(doc(db, 'exam_configs', 'VII'), {
        ...DEFAULT_EXAM_CONFIGS.VII,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (!cfg8Snap.exists()) {
      batch.set(doc(db, 'exam_configs', 'VIII'), {
        ...DEFAULT_EXAM_CONFIGS.VIII,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    const existingIds = new Set(qSnap.docs.map((d) => d.id));
    if (existingIds.size === 0) {
      for (const q of [...CLASS_VII_QUESTIONS, ...CLASS_VIII_QUESTIONS]) {
        batch.set(doc(db, 'exam_questions_public', q.id), toPublicQuestionDoc(q));
      }
      hasWrites = true;
    }

    if (!key7Snap.exists()) {
      batch.set(doc(db, 'exam_answer_keys', 'VII'), {
        grade: 'VII',
        items: buildAnswerKeyMap(CLASS_VII_QUESTIONS),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (!key8Snap.exists()) {
      batch.set(doc(db, 'exam_answer_keys', 'VIII'), {
        grade: 'VIII',
        items: buildAnswerKeyMap(CLASS_VIII_QUESTIONS),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'exam_configs|exam_questions_public|exam_answer_keys');
  }
}

export function subscribePublicConfigsAndCounts(
  onUpdate: (data: {
    configs: Record<GradeLevel, ExamConfig>;
    questionCounts: Record<GradeLevel, number>;
  }) => void
): Unsubscribe {
  let latestConfigs: Record<GradeLevel, ExamConfig> = {
    VII: { ...DEFAULT_EXAM_CONFIGS.VII },
    VIII: { ...DEFAULT_EXAM_CONFIGS.VIII },
  };
  let latestCounts: Record<GradeLevel, number> = {
    VII: CLASS_VII_QUESTIONS.length,
    VIII: CLASS_VIII_QUESTIONS.length,
  };

  const emit = () => {
    onUpdate({
      configs: { VII: { ...latestConfigs.VII }, VIII: { ...latestConfigs.VIII } },
      questionCounts: { ...latestCounts },
    });
  };

  const unsubConfigs = onSnapshot(
    collection(db, 'exam_configs'),
    (snap) => {
      for (const d of snap.docs) {
        const cfg = d.data() as ExamConfig;
        if (cfg.grade === 'VII' || cfg.grade === 'VIII') {
          latestConfigs[cfg.grade] = cfg;
        }
      }
      emit();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'exam_configs');
    }
  );

  const unsubQuestions = onSnapshot(
    collection(db, 'exam_questions_public'),
    (snap) => {
      if (snap.empty) {
        latestCounts = {
          VII: CLASS_VII_QUESTIONS.length,
          VIII: CLASS_VIII_QUESTIONS.length,
        };
      } else {
        let vii = 0;
        let viii = 0;
        for (const d of snap.docs) {
          const grade = d.data().grade;
          if (grade === 'VII') vii += 1;
          else if (grade === 'VIII') viii += 1;
        }
        latestCounts = {
          VII: vii > 0 ? vii : CLASS_VII_QUESTIONS.length,
          VIII: viii > 0 ? viii : CLASS_VIII_QUESTIONS.length,
        };
      }
      emit();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'exam_questions_public');
    }
  );

  return () => {
    unsubConfigs();
    unsubQuestions();
  };
}

async function fetchGradeConfigAndPublicQuestions(grade: GradeLevel): Promise<{
  config: ExamConfig;
  questions: StudentQuestion[];
}> {
  let config: ExamConfig = { ...DEFAULT_EXAM_CONFIGS[grade] };
  try {
    const cfgSnap = await getDoc(doc(db, 'exam_configs', grade));
    if (cfgSnap.exists()) {
      config = cfgSnap.data() as ExamConfig;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `exam_configs/${grade}`);
  }

  let questions: StudentQuestion[] = [];
  try {
    const qSnap = await getDocs(
      query(collection(db, 'exam_questions_public'), where('grade', '==', grade))
    );
    if (!qSnap.empty) {
      questions = qSnap.docs
        .map((d) => fromPublicQuestionDoc(d.data()))
        .sort((a, b) => a.number - b.number);
    } else {
      const source = grade === 'VII' ? CLASS_VII_QUESTIONS : CLASS_VIII_QUESTIONS;
      questions = source.map((q) => stripAnswerFields(q));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'exam_questions_public');
  }

  return { config, questions };
}

async function fetchFullQuestionsForGrading(
  grade: GradeLevel,
  publicQuestions: StudentQuestion[]
): Promise<ExamQuestion[]> {
  const fallbackSource = grade === 'VII' ? CLASS_VII_QUESTIONS : CLASS_VIII_QUESTIONS;
  try {
    const keySnap = await getDoc(doc(db, 'exam_answer_keys', grade));
    const bundle = keySnap.exists() ? (keySnap.data() as ExamAnswerKeyBundle) : null;
    return mergePublicAndKeyQuestions(publicQuestions, bundle, fallbackSource);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `exam_answer_keys/${grade}`);
  }
}

export async function startExamSessionInFirestore(params: {
  studentName: string;
  nis: string;
  className: string;
  grade: GradeLevel;
}): Promise<{
  session: ExamSession;
  config: ExamConfig;
  questions: StudentQuestion[];
}> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Silakan masuk dengan akun Google terlebih dahulu sebelum memulai ujian.');
  }

  const studentName = params.studentName.trim().slice(0, 120);
  const nis = (params.nis.trim() || '-').slice(0, 40);
  const className = params.className.trim().slice(0, 20);
  const grade = params.grade;

  if (studentName.length < 2) {
    throw new Error('Nama lengkap siswa wajib diisi minimal 2 karakter.');
  }

  const { config, questions: rawPublicQuestions } = await fetchGradeConfigAndPublicQuestions(grade);

  if (!config.isOpen) {
    throw new Error(`Ujian PSAS Kelas ${grade} saat ini sedang ditutup oleh guru.`);
  }
  if (rawPublicQuestions.length === 0) {
    throw new Error(`Belum ada soal tersedia untuk Kelas ${grade}.`);
  }

  const ordered = config.shuffleQuestions
    ? shuffleArray(rawPublicQuestions)
    : [...rawPublicQuestions];

  const questionOrder = ordered.map((q) => q.id);
  const optionOrders: Record<string, ('A' | 'B' | 'C' | 'D')[]> = {};
  for (const q of ordered) {
    if (q.options && q.options.length > 0) {
      const keys = q.options.map((o) => o.key);
      optionOrders[q.id] = config.shuffleOptions ? shuffleArray(keys) : keys;
    }
  }

  const studentQuestions: StudentQuestion[] = ordered.map((q) => {
    const ord = optionOrders[q.id];
    if (q.options && ord && ord.length === q.options.length) {
      const byKey = new Map(q.options.map((o) => [o.key, o]));
      return { ...q, options: ord.map((k) => byKey.get(k)!).filter(Boolean) };
    }
    return q;
  });

  const sessionId = `EXM-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const nowIso = new Date().toISOString();

  const sessionPayload: ExamSession = {
    id: sessionId,
    studentUid: user.uid,
    studentEmail: user.email ?? undefined,
    studentName,
    nis,
    className,
    grade,
    status: 'in_progress',
    questionOrder,
    optionOrders,
    answers: {},
    currentQuestionIndex: 0,
    answeredCount: 0,
    totalQuestions: ordered.length,
    score: 0,
    maxScore: 100,
    passed: false,
    kkm: config.kkm,
    violations: [],
    violationCount: 0,
    durationMinutes: config.durationMinutes,
    timeRemainingSec: config.durationMinutes * 60,
    startedAt: nowIso,
    lastActiveAt: nowIso,
  };

  const firestoreDoc = stripUndefined({
    ...sessionPayload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'exam_sessions', sessionId), firestoreDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `exam_sessions/${sessionId}`);
  }

  return {
    session: sessionPayload,
    config,
    questions: studentQuestions,
  };
}

export async function updateExamProgressInFirestore(
  sessionId: string,
  params: {
    answers: Record<string, StudentAnswerValue>;
    currentQuestionIndex: number;
    answeredCount: number;
    timeRemainingSec: number;
  }
): Promise<void> {
  const path = `exam_sessions/${sessionId}`;
  try {
    await updateDoc(doc(db, 'exam_sessions', sessionId), {
      answers: params.answers,
      currentQuestionIndex: Math.max(0, Math.trunc(params.currentQuestionIndex)),
      answeredCount: Math.max(0, Math.trunc(params.answeredCount)),
      timeRemainingSec: Math.max(0, Math.trunc(params.timeRemainingSec)),
      lastActiveAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // If session already ended by teacher/violation, caller handles snapshot
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function finalizeExamSessionInFirestore(params: {
  session: ExamSession;
  questions: StudentQuestion[];
  answers: Record<string, StudentAnswerValue>;
  timeRemainingSec: number;
  terminatedByViolation?: boolean;
  violations?: ViolationLog[];
  violationCount?: number;
  terminationReason?: string;
}): Promise<ExamResultPayload> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Autentikasi pengguna diperlukan untuk menyelesaikan ujian.');
  }

  const { session, questions, answers, timeRemainingSec, terminatedByViolation } = params;
  const sessionRef = doc(db, 'exam_sessions', session.id);
  const completionId = `${user.uid}_${session.grade}`;
  const completionRef = doc(db, 'exam_completions', completionId);
  const nowIso = new Date().toISOString();

  // Check current session state first in case already finalized or force-submitted
  let latestSession: ExamSession = { ...session, answers };
  try {
    const snap = await getDoc(sessionRef);
    if (snap.exists()) {
      latestSession = snap.data() as ExamSession;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `exam_sessions/${session.id}`);
  }

  // Flush latest answers while still in_progress so short-answer keystrokes are persisted
  if (
    latestSession.status === 'in_progress' &&
    JSON.stringify(answers) !== JSON.stringify(latestSession.answers ?? {})
  ) {
    const answeredCount = Object.values(answers).filter((v) =>
      Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim() !== ''
    ).length;
    try {
      await updateDoc(sessionRef, {
        answers,
        answeredCount,
        timeRemainingSec: Math.max(0, Math.trunc(timeRemainingSec)),
        lastActiveAt: nowIso,
        updatedAt: serverTimestamp(),
      });
      latestSession = { ...latestSession, answers, answeredCount };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `exam_sessions/${session.id}`);
    }
  }

  // Step 1: Atomically lock session into finalizing state + create completion receipt
  if (latestSession.status === 'in_progress') {
    const batch = writeBatch(db);
    const step1Status = terminatedByViolation ? 'terminated_finalizing' : 'finalizing';
    const step1Patch = stripUndefined({
      status: step1Status,
      submittedAt: nowIso,
      lastActiveAt: nowIso,
      timeRemainingSec: Math.max(0, Math.trunc(timeRemainingSec)),
      violations: params.violations ?? latestSession.violations,
      violationCount:
        params.violationCount !== undefined
          ? Math.trunc(params.violationCount)
          : latestSession.violationCount,
      terminationReason: params.terminationReason
        ? params.terminationReason.slice(0, 300)
        : undefined,
      updatedAt: serverTimestamp(),
    });

    batch.update(sessionRef, step1Patch);
    batch.set(completionRef, {
      uid: user.uid,
      grade: session.grade,
      sessionId: session.id,
      completedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      latestSession = {
        ...latestSession,
        status: step1Status,
        submittedAt: nowIso,
        lastActiveAt: nowIso,
        timeRemainingSec: Math.max(0, Math.trunc(timeRemainingSec)),
        violations: params.violations ?? latestSession.violations,
        violationCount: params.violationCount ?? latestSession.violationCount,
        terminationReason: params.terminationReason ?? latestSession.terminationReason,
        answers: latestSession.answers ?? answers,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `exam_sessions/${session.id}`);
    }
  }

  // Step 2: Fetch unlocked answer keys and grade exam
  const fullQuestions = await fetchFullQuestionsForGrading(session.grade, questions);
  const mergedForEval: ExamSession = {
    ...latestSession,
    answers:
      Object.keys(answers).length >= Object.keys(latestSession.answers ?? {}).length
        ? answers
        : latestSession.answers,
  };
  const evaluation = evaluateExamSession(mergedForEval, fullQuestions);

  const terminalStatus =
    latestSession.status === 'terminated_finalizing' ||
    latestSession.status === 'terminated_violation' ||
    terminatedByViolation
      ? 'terminated_violation'
      : 'submitted';

  // Step 3: Commit final terminal status & score if still in finalizing state
  if (
    latestSession.status === 'finalizing' ||
    latestSession.status === 'terminated_finalizing'
  ) {
    try {
      await updateDoc(sessionRef, {
        status: terminalStatus,
        score: evaluation.score,
        passed: evaluation.passed,
        answeredCount: evaluation.answeredCount,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `exam_sessions/${session.id}`);
    }
  }

  const finalSession: ExamSession = {
    ...mergedForEval,
    status: terminalStatus,
    score: evaluation.score,
    maxScore: evaluation.maxScore,
    passed: evaluation.passed,
    answeredCount: evaluation.answeredCount,
  };

  return {
    session: finalSession,
    breakdown: evaluation.breakdown,
    items: evaluation.items,
  };
}

export async function recordExamViolationInFirestore(params: {
  session: ExamSession;
  questions: StudentQuestion[];
  answers: Record<string, StudentAnswerValue>;
  config: ExamConfig;
  type: ViolationLog['type'];
  message: string;
  timeRemainingSec: number;
}): Promise<{
  session: ExamSession;
  terminated: boolean;
  violation?: ViolationLog;
  result?: ExamResultPayload;
}> {
  const { session, questions, answers, config, type, message, timeRemainingSec } = params;
  const maxViolations = config.maxViolations || 3;

  // Read latest server state to ensure accurate violation count
  let current = session;
  try {
    const snap = await getDoc(doc(db, 'exam_sessions', session.id));
    if (snap.exists()) {
      current = snap.data() as ExamSession;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `exam_sessions/${session.id}`);
  }

  if (current.status !== 'in_progress') {
    const result = await finalizeExamSessionInFirestore({
      session: current,
      questions,
      answers: current.answers ?? answers,
      timeRemainingSec,
      terminatedByViolation: current.status === 'terminated_violation',
    });
    return {
      session: result.session,
      terminated: result.session.status === 'terminated_violation',
      result,
    };
  }

  const nextCount = current.violationCount + 1;
  const violation: ViolationLog = {
    count: nextCount,
    type,
    message,
    timestamp: new Date().toISOString(),
  };
  const nextViolations = [...current.violations, violation];

  if (nextCount >= maxViolations) {
    const terminationReason = `Ujian dihentikan otomatis karena telah mencapai ${maxViolations}x pelanggaran integritas (${violation.message}).`;
    const result = await finalizeExamSessionInFirestore({
      session: current,
      questions,
      answers,
      timeRemainingSec,
      terminatedByViolation: true,
      violations: nextViolations,
      violationCount: nextCount,
      terminationReason,
    });
    return {
      session: result.session,
      terminated: true,
      violation,
      result,
    };
  }

  try {
    await updateDoc(doc(db, 'exam_sessions', session.id), {
      violations: nextViolations,
      violationCount: nextCount,
      lastActiveAt: violation.timestamp,
      timeRemainingSec: Math.max(0, Math.trunc(timeRemainingSec)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `exam_sessions/${session.id}`);
  }

  return {
    session: {
      ...current,
      violations: nextViolations,
      violationCount: nextCount,
      lastActiveAt: violation.timestamp,
      timeRemainingSec: Math.max(0, Math.trunc(timeRemainingSec)),
    },
    terminated: false,
    violation,
  };
}

export async function resumeSessionFromFirestore(sessionId: string): Promise<{
  session: ExamSession;
  config: ExamConfig;
  questions?: StudentQuestion[];
  result?: ExamResultPayload;
} | null> {
  const path = `exam_sessions/${sessionId}`;
  let snap;
  try {
    snap = await getDoc(doc(db, 'exam_sessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) return null;

  const session = snap.data() as ExamSession;
  const { config, questions: rawQuestions } = await fetchGradeConfigAndPublicQuestions(session.grade);

  const qMap = new Map(rawQuestions.map((q) => [q.id, q]));
  const orderedQuestions: StudentQuestion[] = session.questionOrder
    .map((qid) => qMap.get(qid))
    .filter((q): q is StudentQuestion => Boolean(q))
    .map((q) => {
      const ord = session.optionOrders?.[q.id];
      if (q.options && ord && ord.length === q.options.length) {
        const byKey = new Map(q.options.map((o) => [o.key, o]));
        return { ...q, options: ord.map((k) => byKey.get(k)!).filter(Boolean) };
      }
      return q;
    });

  if (session.status === 'in_progress') {
    return {
      session,
      config,
      questions: orderedQuestions,
    };
  }

  const result = await finalizeExamSessionInFirestore({
    session,
    questions: orderedQuestions,
    answers: session.answers ?? {},
    timeRemainingSec: session.timeRemainingSec,
    terminatedByViolation:
      session.status === 'terminated_violation' || session.status === 'terminated_finalizing',
  });

  return {
    session: result.session,
    config,
    result,
  };
}

export function subscribeStudentSessionDoc(
  sessionId: string,
  onUpdate: (session: ExamSession) => void
): Unsubscribe {
  const path = `exam_sessions/${sessionId}`;
  return onSnapshot(
    doc(db, 'exam_sessions', sessionId),
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as ExamSession);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function buildResultPayloadForStudentSession(
  session: ExamSession,
  questions: StudentQuestion[]
): Promise<ExamResultPayload> {
  const fullQuestions = await fetchFullQuestionsForGrading(session.grade, questions);
  const evaluation = evaluateExamSession(session, fullQuestions);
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

// ================= TEACHER / ADMIN REAL-TIME STREAMS & MUTATIONS =================

export function subscribeTeacherDashboardData(callbacks: {
  onConfigs: (configs: Record<GradeLevel, ExamConfig>) => void;
  onQuestions: (questions: Record<GradeLevel, ExamQuestion[]>) => void;
  onSessions: (sessions: ExamSession[]) => void;
  onAdmins: (admins: AdminUserRecord[]) => void;
}): Unsubscribe {
  let publicQuestions: StudentQuestion[] = [];
  const keyBundles: Record<GradeLevel, ExamAnswerKeyBundle | null> = {
    VII: null,
    VIII: null,
  };

  const emitMergedQuestions = () => {
    const viiPublic = publicQuestions.filter((q) => q.grade === 'VII');
    const viiiPublic = publicQuestions.filter((q) => q.grade === 'VIII');
    callbacks.onQuestions({
      VII:
        viiPublic.length > 0
          ? mergePublicAndKeyQuestions(viiPublic, keyBundles.VII, CLASS_VII_QUESTIONS)
          : [...CLASS_VII_QUESTIONS],
      VIII:
        viiiPublic.length > 0
          ? mergePublicAndKeyQuestions(viiiPublic, keyBundles.VIII, CLASS_VIII_QUESTIONS)
          : [...CLASS_VIII_QUESTIONS],
    });
  };

  const unsubConfigs = onSnapshot(
    collection(db, 'exam_configs'),
    (snap) => {
      const next: Record<GradeLevel, ExamConfig> = {
        VII: { ...DEFAULT_EXAM_CONFIGS.VII },
        VIII: { ...DEFAULT_EXAM_CONFIGS.VIII },
      };
      for (const d of snap.docs) {
        const cfg = d.data() as ExamConfig;
        if (cfg.grade === 'VII' || cfg.grade === 'VIII') {
          next[cfg.grade] = cfg;
        }
      }
      callbacks.onConfigs(next);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'exam_configs');
    }
  );

  const unsubPublicQ = onSnapshot(
    collection(db, 'exam_questions_public'),
    (snap) => {
      publicQuestions = snap.docs.map((d) => fromPublicQuestionDoc(d.data()));
      emitMergedQuestions();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'exam_questions_public');
    }
  );

  const unsubKey7 = onSnapshot(
    doc(db, 'exam_answer_keys', 'VII'),
    (snap) => {
      keyBundles.VII = snap.exists() ? (snap.data() as ExamAnswerKeyBundle) : null;
      emitMergedQuestions();
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'exam_answer_keys/VII');
    }
  );

  const unsubKey8 = onSnapshot(
    doc(db, 'exam_answer_keys', 'VIII'),
    (snap) => {
      keyBundles.VIII = snap.exists() ? (snap.data() as ExamAnswerKeyBundle) : null;
      emitMergedQuestions();
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'exam_answer_keys/VIII');
    }
  );

  const unsubSessions = onSnapshot(
    query(collection(db, 'exam_sessions'), orderBy('startedAt', 'desc')),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ExamSession);
      callbacks.onSessions(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'exam_sessions');
    }
  );

  const unsubAdmins = onSnapshot(
    collection(db, 'admins'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as AdminUserRecord);
      callbacks.onAdmins(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'admins');
    }
  );

  return () => {
    unsubConfigs();
    unsubPublicQ();
    unsubKey7();
    unsubKey8();
    unsubSessions();
    unsubAdmins();
  };
}

export async function updateExamConfigInFirestore(
  grade: GradeLevel,
  current: ExamConfig,
  patch: Partial<ExamConfig>
): Promise<ExamConfig> {
  const next: ExamConfig = {
    grade,
    title: current.title,
    subject: current.subject,
    academicYear: current.academicYear,
    durationMinutes:
      typeof patch.durationMinutes === 'number' &&
      patch.durationMinutes >= 5 &&
      patch.durationMinutes <= 240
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
      typeof patch.shuffleOptions === 'boolean' ? patch.shuffleOptions : current.shuffleOptions,
    isOpen: typeof patch.isOpen === 'boolean' ? patch.isOpen : current.isOpen,
    maxViolations:
      typeof patch.maxViolations === 'number' &&
      patch.maxViolations >= 1 &&
      patch.maxViolations <= 10
        ? Math.floor(patch.maxViolations)
        : current.maxViolations,
  };

  try {
    await setDoc(doc(db, 'exam_configs', grade), {
      ...next,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `exam_configs/${grade}`);
  }

  return next;
}

export async function saveQuestionInFirestore(
  grade: GradeLevel,
  currentGradeQuestions: ExamQuestion[],
  payload: Partial<ExamQuestion>,
  isNew: boolean
): Promise<void> {
  const nextQuestion: ExamQuestion = isNew
    ? {
        id: `${grade}-${Date.now().toString(36).toUpperCase()}`,
        grade,
        number: currentGradeQuestions.length + 1,
        section: payload.section ?? 'A',
        type: payload.type ?? 'single_choice',
        prompt: String(payload.prompt ?? '').trim(),
        subPrompt: payload.subPrompt?.trim() || undefined,
        table: payload.table,
        codeBlock: payload.codeBlock,
        extraNote: payload.extraNote,
        diagramId: payload.diagramId,
        diagramCaption: payload.diagramCaption,
        options: payload.options,
        trueFalseLabels: payload.trueFalseLabels,
        correctAnswer: payload.correctAnswer ?? 'A',
        acceptedAnswers: payload.acceptedAnswers,
        points: typeof payload.points === 'number' && payload.points > 0 ? payload.points : 2,
        topic: String(payload.topic ?? 'Informatika').trim(),
        explanation: String(payload.explanation ?? 'Pembahasan belum ditambahkan.').trim(),
      }
    : {
        ...(currentGradeQuestions.find((q) => q.id === payload.id) ?? ({} as ExamQuestion)),
        ...payload,
        grade,
        id: String(payload.id),
      };

  const nextList = isNew
    ? [...currentGradeQuestions, nextQuestion]
    : currentGradeQuestions.map((q) => (q.id === nextQuestion.id ? nextQuestion : q));

  const batch = writeBatch(db);
  batch.set(doc(db, 'exam_questions_public', nextQuestion.id), toPublicQuestionDoc(nextQuestion));
  batch.set(doc(db, 'exam_answer_keys', grade), {
    grade,
    items: buildAnswerKeyMap(nextList),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `exam_questions_public/${nextQuestion.id}|exam_answer_keys/${grade}`
    );
  }
}

export async function deleteQuestionInFirestore(
  grade: GradeLevel,
  currentGradeQuestions: ExamQuestion[],
  questionId: string
): Promise<void> {
  const remaining = currentGradeQuestions
    .filter((q) => q.id !== questionId)
    .map((q, idx) => ({ ...q, number: idx + 1 }));

  const batch = writeBatch(db);
  batch.delete(doc(db, 'exam_questions_public', questionId));
  for (const q of remaining) {
    batch.set(doc(db, 'exam_questions_public', q.id), toPublicQuestionDoc(q));
  }
  batch.set(doc(db, 'exam_answer_keys', grade), {
    grade,
    items: buildAnswerKeyMap(remaining),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `exam_questions_public/${questionId}|exam_answer_keys/${grade}`
    );
  }
}

export async function resetGradeQuestionsInFirestore(
  grade: GradeLevel,
  currentGradeQuestions: ExamQuestion[]
): Promise<void> {
  const officialList = JSON.parse(
    JSON.stringify(grade === 'VII' ? CLASS_VII_QUESTIONS : CLASS_VIII_QUESTIONS)
  ) as ExamQuestion[];
  const officialIds = new Set(officialList.map((q) => q.id));

  const batch = writeBatch(db);
  for (const oldQ of currentGradeQuestions) {
    if (!officialIds.has(oldQ.id)) {
      batch.delete(doc(db, 'exam_questions_public', oldQ.id));
    }
  }
  for (const q of officialList) {
    batch.set(doc(db, 'exam_questions_public', q.id), toPublicQuestionDoc(q));
  }
  batch.set(doc(db, 'exam_answer_keys', grade), {
    grade,
    items: buildAnswerKeyMap(officialList),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `exam_questions_public|exam_answer_keys/${grade}`);
  }
}

export async function forceSubmitSessionInFirestore(
  session: ExamSession,
  gradeQuestions: ExamQuestion[]
): Promise<void> {
  if (session.status !== 'in_progress') return;

  const evaluation = evaluateExamSession(session, gradeQuestions);
  const nowIso = new Date().toISOString();

  const batch = writeBatch(db);
  batch.update(doc(db, 'exam_sessions', session.id), {
    status: 'submitted',
    score: evaluation.score,
    passed: evaluation.passed,
    answeredCount: evaluation.answeredCount,
    submittedAt: nowIso,
    lastActiveAt: nowIso,
    terminationReason: 'Ujian diakhiri oleh guru pengawas.',
    updatedAt: serverTimestamp(),
  });

  if (session.studentUid) {
    const completionId = `${session.studentUid}_${session.grade}`;
    batch.set(doc(db, 'exam_completions', completionId), {
      uid: session.studentUid,
      grade: session.grade,
      sessionId: session.id,
      completedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `exam_sessions/${session.id}`);
  }
}

export async function deleteSessionInFirestore(sessionId: string): Promise<void> {
  const path = `exam_sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'exam_sessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addAdminUserInFirestore(uid: string, email: string): Promise<void> {
  const cleanUid = uid.trim();
  const cleanEmail = email.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanUid)) {
    throw new Error('Format UID Firebase tidak valid.');
  }
  if (!cleanEmail || cleanEmail.length < 3 || cleanEmail.length > 160) {
    throw new Error('Alamat email pengawas tidak valid.');
  }

  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      uid: cleanUid,
      email: cleanEmail,
      addedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${cleanUid}`);
  }
}

export async function removeAdminUserInFirestore(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `admins/${uid}`);
  }
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateHexSalt(byteLen = 16): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function saveTeacherPinInFirestore(pin: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Silakan masuk dengan akun Google pengawas terlebih dahulu.');
  }
  const salt = generateHexSalt(16);
  const pinHash = await sha256Hex(`${salt}:${pin}`);
  try {
    await setDoc(doc(db, 'teacher_security', 'pin'), {
      salt,
      pinHash,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'teacher_security/pin');
  }
}

export async function verifyTeacherPinInFirestore(
  pin: string
): Promise<'verified' | 'invalid' | 'uninitialized'> {
  try {
    const snap = await getDoc(doc(db, 'teacher_security', 'pin'));
    if (!snap.exists()) {
      return 'uninitialized';
    }
    const data = snap.data() as { salt?: unknown; pinHash?: unknown };
    if (typeof data.salt !== 'string' || typeof data.pinHash !== 'string') {
      return 'uninitialized';
    }
    const computed = await sha256Hex(`${data.salt}:${pin}`);
    return computed === data.pinHash ? 'verified' : 'invalid';
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'teacher_security/pin');
  }
}

