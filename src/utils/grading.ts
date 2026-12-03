import type {
  ExamQuestion,
  ExamResultPayload,
  ExamSection,
  ExamSession,
  GradedQuestionResult,
  StudentAnswerValue,
  StudentQuestion,
} from '../types/exam';

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function stripAnswerFields(
  question: ExamQuestion,
  optionOrder?: ('A' | 'B' | 'C' | 'D')[]
): StudentQuestion {
  const { correctAnswer: _c, acceptedAnswers: _a, explanation: _e, ...rest } = question;
  if (rest.options && optionOrder && optionOrder.length === rest.options.length) {
    const byKey = new Map(rest.options.map((o) => [o.key, o]));
    rest.options = optionOrder.map((k) => byKey.get(k)!).filter(Boolean);
  }
  return rest;
}

export function gradeQuestion(
  question: ExamQuestion,
  rawAnswer: StudentAnswerValue | undefined | null
): {
  earnedPoints: number;
  isCorrect: boolean;
  isPartial: boolean;
} {
  if (rawAnswer === undefined || rawAnswer === null) {
    return { earnedPoints: 0, isCorrect: false, isPartial: false };
  }

  if (question.type === 'single_choice') {
    const ans = typeof rawAnswer === 'string' ? rawAnswer.trim().toUpperCase() : '';
    const key = String(question.correctAnswer).trim().toUpperCase();
    const ok = ans !== '' && ans === key;
    return { earnedPoints: ok ? question.points : 0, isCorrect: ok, isPartial: false };
  }

  if (question.type === 'true_false') {
    const ans = typeof rawAnswer === 'string' ? normalizeText(rawAnswer) : '';
    const key = normalizeText(String(question.correctAnswer));
    const ok = ans !== '' && ans === key;
    return { earnedPoints: ok ? question.points : 0, isCorrect: ok, isPartial: false };
  }

  if (question.type === 'multi_choice') {
    const selected = Array.isArray(rawAnswer)
      ? Array.from(new Set(rawAnswer.map((s) => s.trim().toUpperCase())))
      : [];
    const expected = Array.isArray(question.correctAnswer)
      ? question.correctAnswer.map((s) => s.trim().toUpperCase())
      : [String(question.correctAnswer).trim().toUpperCase()];

    if (selected.length === 0) {
      return { earnedPoints: 0, isCorrect: false, isPartial: false };
    }

    const correctSelected = selected.filter((item) => expected.includes(item)).length;
    const wrongSelected = selected.filter((item) => !expected.includes(item)).length;

    if (correctSelected === expected.length && wrongSelected === 0) {
      return { earnedPoints: question.points, isCorrect: true, isPartial: false };
    }

    // Proportional partial credit when at least one right answer is selected and total selected <= expected.length
    if (correctSelected > 0 && selected.length <= expected.length) {
      const partialScore = Number(
        ((correctSelected / expected.length) * question.points * 0.5).toFixed(2)
      );
      return { earnedPoints: partialScore, isCorrect: false, isPartial: true };
    }

    return { earnedPoints: 0, isCorrect: false, isPartial: false };
  }

  // short_answer
  const ans = typeof rawAnswer === 'string' ? normalizeText(rawAnswer) : '';
  if (!ans) {
    return { earnedPoints: 0, isCorrect: false, isPartial: false };
  }

  const validSet = new Set<string>([
    normalizeText(String(question.correctAnswer)),
    ...(question.acceptedAnswers ?? []).map(normalizeText),
  ]);

  const ok = validSet.has(ans);
  return { earnedPoints: ok ? question.points : 0, isCorrect: ok, isPartial: false };
}

export function evaluateExamSession(
  session: ExamSession,
  questions: ExamQuestion[]
): {
  score: number;
  maxScore: number;
  passed: boolean;
  answeredCount: number;
  breakdown: ExamResultPayload['breakdown'];
  items: GradedQuestionResult[];
} {
  const questionMap = new Map(questions.map((q) => [q.id, q]));
  const orderedQuestions = session.questionOrder
    .map((id) => questionMap.get(id))
    .filter((q): q is ExamQuestion => Boolean(q));

  const breakdown: ExamResultPayload['breakdown'] = {
    A: { earned: 0, max: 0, correct: 0, total: 0 },
    B: { earned: 0, max: 0, correct: 0, total: 0 },
    C: { earned: 0, max: 0, correct: 0, total: 0 },
    D: { earned: 0, max: 0, correct: 0, total: 0 },
  };

  let totalEarned = 0;
  let totalMax = 0;
  let answeredCount = 0;

  const items: GradedQuestionResult[] = orderedQuestions.map((q, idx) => {
    const rawAns = session.answers[q.id];
    const hasAnswer = Array.isArray(rawAns)
      ? rawAns.length > 0
      : typeof rawAns === 'string' && rawAns.trim() !== '';

    if (hasAnswer) {
      answeredCount += 1;
    }

    const { earnedPoints, isCorrect, isPartial } = gradeQuestion(q, rawAns);
    totalEarned += earnedPoints;
    totalMax += q.points;

    breakdown[q.section].earned = Number((breakdown[q.section].earned + earnedPoints).toFixed(2));
    breakdown[q.section].max += q.points;
    breakdown[q.section].total += 1;
    if (isCorrect) {
      breakdown[q.section].correct += 1;
    }

    return {
      questionId: q.id,
      number: idx + 1,
      section: q.section,
      type: q.type,
      prompt: q.prompt,
      subPrompt: q.subPrompt,
      table: q.table,
      codeBlock: q.codeBlock,
      extraNote: q.extraNote,
      diagramId: q.diagramId,
      diagramCaption: q.diagramCaption,
      options: q.options,
      trueFalseLabels: q.trueFalseLabels,
      studentAnswer: hasAnswer ? rawAns : null,
      correctAnswer: q.correctAnswer,
      earnedPoints,
      maxPoints: q.points,
      isCorrect,
      isPartial,
      topic: q.topic,
      explanation: q.explanation,
    };
  });

  const normalizedScore =
    totalMax > 0 ? Math.round(((totalEarned / totalMax) * 100) * 10) / 10 : 0;

  return {
    score: normalizedScore,
    maxScore: 100,
    passed: normalizedScore >= session.kkm,
    answeredCount,
    breakdown,
    items,
  };
}
