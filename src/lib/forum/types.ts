// 토론(B 논증형 + C 해석형) 데이터 계약. 근거: docs/forum-claim-map/bc-methodology.md, b0-prereg.md.
// 범위는 원안(강의 목적·토론 주제·작성자 글 사이의 연관도 + AI 첨언)만이다 (docs/decisions.md U24).
// 이 디렉터리의 함수는 브라우저 API에 기대지 않는 순수 함수로 둔다(테스트·화면이 함께 쓴다).

/** B = 논증형, C = 해석형(문학) */
export type ForumKind = "argument" | "interpretation";

export const FORUM_KIND_LABEL: Record<ForumKind, string> = {
  argument: "논증형 토론",
  interpretation: "해석형 토론 (문학)",
};

/** 강의 목적. 강의계획서 목표에서 꺼낸다(src/lib/syllabus) */
export interface ForumObjective {
  id: string;
  kind: "content" | "competency";
  text: string;
  /** 이 목표를 꺼내 온 강의계획서 목표 id */
  syllabusId?: string;
}

export interface SubQuestion {
  id: string;
  text: string;
}

export interface ForumPost {
  id: string;
  author: string;
  /** null이면 과제 안내 글에 바로 단 글 */
  parentId: string | null;
  createdAt: string;
  text: string;
}

/** C형의 작품. 행 단위로 둔다 */
export interface ForumWork {
  title: string;
  author: string;
  source: string;
  stanzas: string[][];
}

/** Mock(규칙 기반, AI 아님)이 쓰는 단서. 데이터와 함께 두어 강좌마다 다르게 쓴다 */
export interface ForumMockCues {
  /** 주제와 이어지는지 볼 단어 (주제 이탈 판단) */
  topic: string[];
  /** 하위 논점별 단서 */
  questions: Record<string, string[]>;
}

export interface ForumDataset {
  dataVersion: string;
  forum: {
    id: string;
    courseId: string;
    sectionNumber: number;
    name: string;
    kind: ForumKind;
    /** 토론 주제 (한 문장) */
    topic: string;
    /** 교수가 올린 과제 안내 글 */
    intro: string;
    opensAt: string;
    closesAt: string;
  };
  objectives: ForumObjective[];
  subQuestions: SubQuestion[];
  work: ForumWork | null;
  posts: ForumPost[];
  mock: ForumMockCues;
  /** 이 데이터가 합성 글이라는 표시. 화면은 항상 이 문구를 보인다 */
  provenance: string;
}

/** 글 배정 값: Q id, 새 논점 후보, 주제 이탈, 판단 보류 */
export type AssignmentTarget = string | "new" | "off" | "hold";

export const SPECIAL_TARGET_LABEL: Record<"new" | "off" | "hold", string> = {
  new: "새 논점 후보",
  off: "주제 이탈",
  hold: "판단 보류",
};
