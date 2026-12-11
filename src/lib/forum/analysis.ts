// 토론 분석의 계산 부분 (b0-prereg.md §6 분석 설정 고정). 거리는 "어휘 연관도·후보"로만 쓴다(품질 판정 금지, SB2).
import { CharTfidf, sparseCosine, type SparseVec } from "./tfidf";
import type { AssignmentTarget, ForumDataset } from "./types";

// ── TF-IDF 말뭉치 (§6: 목표 + Q 문장 + 주제 + 안내 글 + 원본 글). 말뭉치는 사전 등록 그대로 둔다 ──

export interface ForumVectors {
  model: CharTfidf;
  /** Q 문서 = Q 문장 + 주제 문장 */
  question: Map<string, SparseVec>;
  post: Map<string, SparseVec>;
}

export function qDocument(ds: ForumDataset, qId: string): string {
  const q = ds.subQuestions.find((x) => x.id === qId);
  return `${q?.text ?? ""} ${ds.forum.topic}`;
}

export function fitForum(ds: ForumDataset): ForumVectors {
  const docs = [...ds.objectives.map((o) => o.text), ...ds.subQuestions.map((q) => q.text), ds.forum.topic, ds.forum.intro, ...ds.posts.map((p) => p.text)];
  const model = new CharTfidf(2, 4, "max").fit(docs);
  return {
    model,
    question: new Map(ds.subQuestions.map((q) => [q.id, model.transform(qDocument(ds, q.id))])),
    post: new Map(ds.posts.map((p) => [p.id, model.transform(p.text)])),
  };
}

// ── 주제 ↔ 글: 어휘 후보 (S2) ──

export interface Candidate {
  qId: string;
  cosine: number;
}

/** 글마다 Q 문서와의 코사인 내림차순 (동점은 Q id 순). 영벡터면 빈 배열(§6) */
export function lexicalCandidates(ds: ForumDataset, v: ForumVectors = fitForum(ds)): Record<string, Candidate[]> {
  const out: Record<string, Candidate[]> = {};
  for (const p of ds.posts) {
    const pv = v.post.get(p.id)!;
    if (pv.size === 0) {
      out[p.id] = [];
      continue;
    }
    out[p.id] = ds.subQuestions
      .map((q) => ({ qId: q.id, cosine: sparseCosine(pv, v.question.get(q.id)!) }))
      .sort((a, b) => b.cosine - a.cosine || a.qId.localeCompare(b.qId));
  }
  return out;
}

// ── 논의 지도: 집계 (T4, T8) ──

export interface PostAssignment {
  postId: string;
  primary: AssignmentTarget;
  secondary: string[];
}

export interface QuestionCount {
  qId: string;
  primaryPosts: number;
  primaryAuthors: number;
  /** 주 배정 + 부 배정 */
  anyPosts: number;
  anyAuthors: number;
}

export interface DiscussionAggregate {
  totalPosts: number;
  totalAuthors: number;
  replies: number;
  /** 답글 묶음(스레드) 수: 과제에 바로 단 글 하나가 한 스레드 */
  threads: number;
  questions: QuestionCount[];
  special: Record<"new" | "off" | "hold", { posts: number; authors: number }>;
  /** 배정 결과가 없는 글 (아직 분석 전이거나 결과 누락) */
  unassigned: number;
}

export function aggregate(ds: ForumDataset, assignments: PostAssignment[]): DiscussionAggregate {
  const authorOf = new Map(ds.posts.map((p) => [p.id, p.author]));
  const byPost = new Map(assignments.map((a) => [a.postId, a]));
  const questions = ds.subQuestions.map((q) => {
    const prim = assignments.filter((a) => a.primary === q.id);
    const any = assignments.filter((a) => a.primary === q.id || a.secondary.includes(q.id));
    return {
      qId: q.id,
      primaryPosts: prim.length,
      primaryAuthors: new Set(prim.map((a) => authorOf.get(a.postId))).size,
      anyPosts: any.length,
      anyAuthors: new Set(any.map((a) => authorOf.get(a.postId))).size,
    };
  });
  const sp = (t: "new" | "off" | "hold") => {
    const xs = assignments.filter((a) => a.primary === t);
    return { posts: xs.length, authors: new Set(xs.map((a) => authorOf.get(a.postId))).size };
  };
  return {
    totalPosts: ds.posts.length,
    totalAuthors: new Set(ds.posts.map((p) => p.author)).size,
    replies: ds.posts.filter((p) => p.parentId !== null).length,
    threads: ds.posts.filter((p) => p.parentId === null).length,
    questions,
    special: { new: sp("new"), off: sp("off"), hold: sp("hold") },
    unassigned: ds.posts.filter((p) => !byPost.has(p.id)).length,
  };
}
