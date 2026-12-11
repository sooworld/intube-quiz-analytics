// 토론 AI 작업의 입력을 데이터에서 만든다 (순수 함수). 어휘 단서(TF-IDF)는 브라우저에서 계산한다(키 불필요).
import type { ForumProfileInput } from "../ai/tasks/forumProfile";
import { fitForum, lexicalCandidates, type Candidate } from "./analysis";
import type { ForumDataset } from "./types";

/** 글마다 TF-IDF 어휘 후보 (하위 논점별 코사인 내림차순) */
export function postHints(ds: ForumDataset): Record<string, Candidate[]> {
  return lexicalCandidates(ds, fitForum(ds));
}

export function profileInput(ds: ForumDataset, hints: Record<string, Candidate[]> = postHints(ds)): ForumProfileInput {
  return {
    forumId: ds.forum.id,
    kind: ds.forum.kind,
    topic: ds.forum.topic,
    subQuestions: ds.subQuestions.map((q) => ({ id: q.id, text: q.text })),
    work: ds.work,
    posts: ds.posts.map((p) => ({ id: p.id, parentId: p.parentId, text: p.text })),
    hints,
  };
}
