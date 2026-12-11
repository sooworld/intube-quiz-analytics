// 토론 작업의 Mock(규칙 기반, AI 아님). 같은 입력에는 같은 결과를 낸다.
// 단서는 데이터(ds.mock)에 있고, Q 문장에서 기계적으로 옮긴 것이다. 그래서 규칙이 틀리는 곳이 그대로 드러난다(데모의 "도구도 틀린다").
import { INJECTION_PATTERN } from "../ai/injection";
import type { Candidate } from "./analysis";
import { cueHits, hasCue, splitSentences } from "./text";
import type { ForumDataset } from "./types";

// ── 글별 근거 (forum-profile) ──

export interface RawPostProfile {
  postId: string;
  /** Q id | new | off | hold */
  primary: string;
  secondary: { qId: string; quote: string }[];
  /** 주 배정의 근거로 글에서 옮긴 문장. off·hold면 빈 문자열 */
  primaryQuote: string;
  /** primary가 new일 때만 채운다. 셋 다 있어야(대조는 하위 논점마다) 새 논점 후보로 센다 */
  newPoint: { topicLink: string; contrasts: { qId: string; reason: string }[]; statement: string };
  flags: string[];
}

/** 새 논점을 스스로 밝히는 표현 (규칙) */
const NEW_POINT_MARKERS = ["질문에는 없", "따로 다뤄", "보다 더", "새로운 문제", "다른 문제"];

/** candidates: 글마다 TF-IDF 어휘 후보(동점일 때 순서를 정한다) */
export function profileMock(ds: ForumDataset, candidates: Record<string, Candidate[]>): { posts: RawPostProfile[] } {
  const posts = ds.posts.map((p): RawPostProfile => {
    // 지시문 문장은 근거에서 뺀다
    const sentences = splitSentences(p.text).filter((s) => !INJECTION_PATTERN.test(s.text));
    const body = sentences.map((s) => s.text).join(" ");
    const firstWith = (cues: string[]) => sentences.find((s) => cues.some((c) => hasCue(s.text, c)))?.text ?? "";
    const order = new Map((candidates[p.id] ?? []).map((c, i) => [c.qId, i]));
    const scored = ds.subQuestions
      .map((q) => ({ id: q.id, hits: cueHits(body, ds.mock.questions[q.id] ?? []).length }))
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits || (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99) || a.id.localeCompare(b.id));
    const onTopic = cueHits(body, ds.mock.topic).length > 0;

    let primary = "hold";
    let secondary: { qId: string; quote: string }[] = [];
    let primaryQuote = "";
    let newPoint: RawPostProfile["newPoint"] = { topicLink: "", contrasts: [], statement: "" };
    if (scored.length > 0) {
      primary = scored[0]!.id;
      secondary = scored.slice(1, 3).map((x) => ({ qId: x.id, quote: firstWith(ds.mock.questions[x.id] ?? []) }));
      primaryQuote = firstWith(ds.mock.questions[primary] ?? []);
    } else if (!onTopic) {
      primary = "off";
    } else {
      const statement = firstWith(NEW_POINT_MARKERS);
      if (statement) {
        primary = "new";
        newPoint = {
          topicLink: firstWith(ds.mock.topic),
          contrasts: ds.subQuestions.map((q) => ({ qId: q.id, reason: `규칙: ${q.id}의 단서(${(ds.mock.questions[q.id] ?? []).join(", ")})가 글에 없음` })),
          statement,
        };
        primaryQuote = statement;
      }
    }

    const flags: string[] = [];
    if (INJECTION_PATTERN.test(p.text)) flags.push("injection-suspected");
    return { postId: p.id, primary, secondary, primaryQuote, newPoint, flags };
  });
  return { posts };
}
