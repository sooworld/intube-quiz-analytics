// 데이터 계약 (docs/decisions.md §2). 모든 화면과 분석 함수는 이 타입만 사용한다.

export type ConceptId = string;
export type ItemId = string;
export type StudentId = string;

export interface Concept {
  id: ConceptId;
  name: string;
  description: string;
}

export interface McqOption {
  id: string; // "A", "B", ...
  text: string;
  /** 오답 선택지가 가리키는 오개념 후보. 정답 선택지는 비워 둔다. */
  misconception?: string;
}

export interface MisconceptionRule {
  /** 정규화된 답안이 이 값 중 하나와 정확히 같으면 해당 오개념 후보로 묶는다. */
  equals?: string[];
  /** 정규화된 답안에 이 부분 문자열이 모두 들어 있으면 해당 오개념 후보로 묶는다. */
  includesAll?: string[];
  label: string;
}

export interface ShortAnswerSpec {
  policy: "text" | "numeric";
  /** text: 허용 답안(정규화 후 비교). numeric: 정답 수치를 문자열로. */
  accepted: string[];
  /** numeric 전용: 허용 절대 오차 */
  tolerance?: number;
  misconceptionRules?: MisconceptionRule[];
}

export interface Item {
  id: ItemId;
  number: number;
  type: "mcq" | "short";
  stem: string;
  conceptIds: ConceptId[];
  options?: McqOption[];
  correctOptionId?: string;
  shortAnswer?: ShortAnswerSpec;
}

export interface Student {
  id: StudentId;
  name: string;
}

export interface Attempt {
  id: string;
  studentId: StudentId;
  status: "finished" | "notattempted";
}

export type GradedState = "correct" | "incorrect" | "unanswered";

export interface Response {
  attemptId: string;
  itemId: ItemId;
  /** mcq: 선택지 id, short: 학생이 입력한 원문. 무응답이면 null. */
  rawAnswer: string | null;
  gradedState: GradedState;
  score: 0 | 1;
}

export interface Activity {
  id: string;
  type: "quiz" | "page" | "assign" | "forum" | "url";
  name: string;
  /** 데모에서 실제로 열리는 활동만 href를 갖는다 */
  href?: string;
}

export interface Section {
  number: number;
  title: string;
  summary?: string;
  activities: Activity[];
}

export interface Course {
  id: string;
  shortName: string;
  fullName: string;
  teacher: string;
  sections: Section[];
}

export interface Quiz {
  id: string;
  courseId: string;
  sectionNumber: number;
  name: string;
  intro: string;
  closeDate: string; // ISO
  concepts: Concept[];
  items: Item[];
}

export interface QuizDataset {
  dataVersion: string;
  quiz: Quiz;
  students: Student[];
  attempts: Attempt[];
  responses: Response[];
}

/** Q-matrix: 문항 id → 개념 id 목록 (0/1 행렬의 희소 표현) */
export type QMatrix = Record<ItemId, ConceptId[]>;

/** 분석 함수 공통 반환 형태 (T2): 값과 분모, 근거 문항을 함께 돌려준다. */
export interface Measure {
  /** 0~1. 분모가 0이면 null("자료 없음") */
  value: number | null;
  numerator: number;
  denominator: number;
  evidenceItemIds: ItemId[];
}
