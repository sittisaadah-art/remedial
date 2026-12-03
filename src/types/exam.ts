export type GradeLevel = 'VII' | 'VIII';

export type QuestionType = 'single_choice' | 'multi_choice' | 'true_false' | 'short_answer';

export type ExamSection = 'A' | 'B' | 'C' | 'D';

export type DiagramId =
  | 'vii-spreadsheet-ui'
  | 'vii-scratch-ui'
  | 'vii-scratch-loop'
  | 'vii-scratch-square'
  | 'viii-book-line-chart'
  | 'viii-club-bar-chart';

export interface QuestionTable {
  title: string;
  headers: string[];
  rows: string[][];
}

export interface QuestionCodeBlock {
  title?: string;
  language?: string;
  code: string;
}

export interface QuestionOption {
  key: 'A' | 'B' | 'C' | 'D';
  text: string;
}

export interface ExamQuestion {
  id: string;
  grade: GradeLevel;
  number: number;
  section: ExamSection;
  type: QuestionType;
  prompt: string;
  subPrompt?: string;
  table?: QuestionTable;
  codeBlock?: QuestionCodeBlock;
  extraNote?: string;
  diagramId?: DiagramId;
  diagramCaption?: string;
  options?: QuestionOption[];
  trueFalseLabels?: [string, string];
  correctAnswer: string | string[];
  acceptedAnswers?: string[];
  points: number;
  topic: string;
  explanation: string;
}

export type StudentQuestion = Omit<ExamQuestion, 'correctAnswer' | 'acceptedAnswers' | 'explanation'>;

export interface ExamConfig {
  grade: GradeLevel;
  title: string;
  subject: string;
  academicYear: string;
  durationMinutes: number;
  kkm: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  isOpen: boolean;
  maxViolations: number;
}

export interface ViolationLog {
  count: number;
  type: 'tab_switch' | 'window_blur' | 'fullscreen_exit' | 'copy_attempt' | 'shortcut_attempt';
  message: string;
  timestamp: string;
}

export type StudentAnswerValue = string | string[];

export interface GradedQuestionResult {
  questionId: string;
  number: number;
  section: ExamSection;
  type: QuestionType;
  prompt: string;
  subPrompt?: string;
  table?: QuestionTable;
  codeBlock?: QuestionCodeBlock;
  extraNote?: string;
  diagramId?: DiagramId;
  diagramCaption?: string;
  options?: QuestionOption[];
  trueFalseLabels?: [string, string];
  studentAnswer: StudentAnswerValue | null;
  correctAnswer: string | string[];
  earnedPoints: number;
  maxPoints: number;
  isCorrect: boolean;
  isPartial?: boolean;
  topic: string;
  explanation: string;
}

export interface ExamSession {
  id: string;
  studentName: string;
  nis: string;
  className: string;
  grade: GradeLevel;
  status: 'in_progress' | 'submitted' | 'terminated_violation';
  questionOrder: string[];
  optionOrders: Record<string, ('A' | 'B' | 'C' | 'D')[]>;
  answers: Record<string, StudentAnswerValue>;
  currentQuestionIndex: number;
  answeredCount: number;
  totalQuestions: number;
  score: number;
  maxScore: number;
  passed: boolean;
  kkm: number;
  violations: ViolationLog[];
  violationCount: number;
  startedAt: string;
  lastActiveAt: string;
  submittedAt: string | null;
  durationMinutes: number;
  timeRemainingSec: number;
  terminationReason?: string;
}

export interface ExamResultPayload {
  session: ExamSession;
  breakdown: Record<ExamSection, { earned: number; max: number; correct: number; total: number }>;
  items: GradedQuestionResult[];
}
