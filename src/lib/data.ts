// 정적 데이터 로더. 빌드 시점(Server Component)에서만 호출한다.
// 퀴즈 응답의 원천은 xAPI Statement 파일이고, QuizDataset은 변환기로 만든 파생값이다 (docs/xapi-plan.md).
import courseFile from "@/data/course.json";
import quizW5Def from "@/data/quiz-w5.json";
import rosterFile from "@/data/roster.json";
import quizW5Statements from "../../public/xapi/quiz-w5.statements.json";
import { COURSE_LIT201 } from "./forum/content/litF3";
import { findForum, forumIdList } from "./forum/registry";
import type { ForumDataset } from "./forum/types";
import type { Course, QuizDataset } from "./types";
import { toQuizDataset, type QuizDefinitionFile } from "./xapi/toDataset";
import type { XStatement } from "./xapi/vocab";

const quizW5 = toQuizDataset(
  quizW5Def as QuizDefinitionFile,
  rosterFile.students,
  quizW5Statements as unknown as XStatement[],
).dataset;

const datasets: Record<string, QuizDataset> = {
  [quizW5.quiz.id]: quizW5,
};

const ALGO101 = courseFile.course as Course;
const LIT201 = COURSE_LIT201;

export function getCourse(): Course {
  return ALGO101;
}

/** 데모의 모든 강좌. 첫 번째(ALGO101)가 기본 강좌다. LIT201은 토론(C형) 데모용으로 2026-11-26에 추가했다 */
export function getCourses(): Course[] {
  return [ALGO101, LIT201];
}

export function getCourseById(id: string): Course | null {
  return getCourses().find((c) => c.id === id) ?? null;
}

// 토론(B 논증형 + C 해석형) 데이터는 합성 글이다 (docs/forum-claim-map/b0-prereg.md)
export function forumIds(): string[] {
  return forumIdList();
}

export function getForum(id: string): ForumDataset | null {
  return findForum(id);
}

export function quizIds(): string[] {
  return Object.keys(datasets);
}

export function getDataset(quizId: string): QuizDataset | null {
  return datasets[quizId] ?? null;
}

export const DEMO_DISCLAIMER =
  "이 데모는 Moodle 5.3 Boost 테마의 화면 구성을 참고한 비공식 데모이며 Moodle HQ와 관련이 없습니다. 모든 데이터는 가상입니다.";
