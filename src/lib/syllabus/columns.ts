// 문제별 개념 표의 열 = 강의계획서 개념에서 고른 집합 (docs/decisions.md U21).
// 퀴즈 데이터의 개념은 처음 열일 뿐이다. 교수는 계획서 개념을 켜고 꺼서 열을 더하고 뺀다.
import type { Concept, ConceptId } from "../types";
import { conceptsFrom } from "./resolve";
import type { Syllabus } from "./types";

/** 고를 수 있는 개념: 계획서의 모든 개념(계획서 순서). 계획서가 없거나 계획서에 없는 퀴즈 개념은 뒤에 붙인다 */
export function conceptPool(syl: Syllabus | null, quizConcepts: Concept[]): Concept[] {
  const pool = syl ? conceptsFrom(syl, syl.concepts.map((c) => c.id)) : [];
  return [...pool, ...quizConcepts.filter((q) => !pool.some((p) => p.id === q.id)).map(({ id, name, description }) => ({ id, name, description }))];
}

/** 열 id를 개념으로 바꾼다. 순서는 계획서 순서로 맞춘다(같은 열 집합이면 늘 같은 순서) */
export function columnConcepts(pool: Concept[], ids: Iterable<ConceptId>): Concept[] {
  const set = new Set(ids);
  return pool.filter((c) => set.has(c.id));
}

export interface ConceptWeekGroup {
  /** 처음 배우는 주차. 계획서에 없는 개념은 null */
  week: number | null;
  concepts: Concept[];
}

/** 고르기 패널: 개념을 처음 배우는 주차별로 묶는다(주차 순, 묶음 안은 계획서 순). 계획서에 없는 개념은 맨 뒤 */
export function conceptsByWeek(syl: Syllabus | null, pool: Concept[]): ConceptWeekGroup[] {
  const groups = new Map<number | null, Concept[]>();
  for (const c of pool) {
    const weeks = syl?.concepts.find((x) => x.id === c.id)?.weeks ?? [];
    const week = weeks.length > 0 ? Math.min(...weeks) : null;
    groups.set(week, [...(groups.get(week) ?? []), c]);
  }
  return [...groups]
    .sort(([a], [b]) => (a ?? Number.MAX_SAFE_INTEGER) - (b ?? Number.MAX_SAFE_INTEGER))
    .map(([week, concepts]) => ({ week, concepts }));
}
