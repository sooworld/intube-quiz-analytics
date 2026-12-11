import { describe, expect, it } from "vitest";
import { forumCommentTask, validateForumComment } from "../src/lib/ai/tasks/forumComment";
import { forumProfileTask, mergeProfileResults, splitProfileInput, validateForumProfile, type ForumProfileResult } from "../src/lib/ai/tasks/forumProfile";
import { isAiDraft } from "../src/lib/state/aiRecords";
import { aggregate, lexicalCandidates } from "../src/lib/forum/analysis";
import { FORUM_F5 } from "../src/lib/forum/content/f5";
import { FORUM_LIT_F3 } from "../src/lib/forum/content/litF3";
import { buildForumFacts } from "../src/lib/forum/facts";
import { profileInput } from "../src/lib/forum/inputs";
import { decide, emptyAssignments, finalAssignments, restoreAssignments, sourceMix } from "../src/lib/forum/state";
import { splitSentences } from "../src/lib/forum/text";
import type { ForumDataset } from "../src/lib/forum/types";

const FORUMS: ForumDataset[] = [FORUM_F5, FORUM_LIT_F3];

describe("토론 합성 자료 무결성", () => {
  it.each(FORUMS.map((ds) => [ds.forum.id, ds] as const))("%s: 글 id가 겹치지 않고, 부모 글이 먼저 있다", (_, ds) => {
    const ids = ds.posts.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [i, p] of ds.posts.entries()) if (p.parentId) expect(ids.slice(0, i)).toContain(p.parentId);
  });

  it.each(FORUMS.map((ds) => [ds.forum.id, ds] as const))("%s: Mock 단서는 있는 하위 논점만 쓴다", (_, ds) => {
    expect(Object.keys(ds.mock.questions).sort()).toEqual(ds.subQuestions.map((q) => q.id).sort());
  });
});

describe("텍스트 도구", () => {
  it("문장을 나누되 큰따옴표 안의 마침표에서는 자르지 않는다", () => {
    const s = splitSentences('그는 "가라. 가라." 하고 말했다. 끝이다.');
    expect(s.map((x) => x.text)).toEqual(['그는 "가라. 가라." 하고 말했다.', "끝이다."]);
    expect(s[1]!.start).toBe('그는 "가라. 가라." 하고 말했다. '.length);
  });
});

describe("분석 계산", () => {
  it("어휘 후보는 결정적이고 내림차순이다", () => {
    const a = lexicalCandidates(FORUM_F5);
    const b = lexicalCandidates(FORUM_F5);
    expect(a).toEqual(b);
    for (const c of Object.values(a)) for (let i = 1; i < c.length; i++) expect(c[i - 1]!.cosine).toBeGreaterThanOrEqual(c[i]!.cosine);
  });

  it("집계: 주 배정과 부 배정 포함 수, 작성자 수를 따로 센다", () => {
    const agg = aggregate(FORUM_F5, [
      { postId: "b01", primary: "Q2", secondary: ["Q1"] },
      { postId: "b18", primary: "Q2", secondary: [] },
      { postId: "b03", primary: "Q1", secondary: [] },
      { postId: "b12", primary: "new", secondary: [] },
    ]);
    const q1 = agg.questions.find((q) => q.qId === "Q1")!;
    const q2 = agg.questions.find((q) => q.qId === "Q2")!;
    expect(q2).toMatchObject({ primaryPosts: 2, primaryAuthors: 1, anyPosts: 2 }); // b01·b18은 같은 작성자
    expect(q1).toMatchObject({ primaryPosts: 1, anyPosts: 2, anyAuthors: 2 });
    expect(agg.special.new.posts).toBe(1);
    expect(agg.unassigned).toBe(FORUM_F5.posts.length - 4);
  });
});

describe("교수 기록", () => {
  it("부 배정은 하위 논점 주 배정일 때만, 최대 두 개", () => {
    let s = emptyAssignments(FORUM_F5.dataVersion);
    s = decide(s, "b01", { primary: "Q2", secondary: ["Q1", "Q3", "Q4", "Q2"] }, null, null, "t");
    expect(s.decisions.b01!.secondary).toEqual(["Q1", "Q3"]);
    s = decide(s, "b12", { primary: "new", secondary: ["Q1"] }, null, null, "t");
    expect(s.decisions.b12!.secondary).toEqual([]);
    const bad = { ...s, decisions: { ...s.decisions, b01: { ...s.decisions.b01!, secondary: ["Q1", "Q3", "Q4"] } } };
    expect(restoreAssignments(bad, FORUM_F5)).toBeNull();
  });

  it("확정할 때 도구 제안을 봤는지 기록한다(자동화 편향 측정용)", () => {
    let s = emptyAssignments(FORUM_F5.dataVersion);
    s = decide(s, "b04", { primary: "Q1", secondary: [] }, { primary: "hold", secondary: [] }, "dr-1", "t1", false);
    expect(s.decisions.b04!.sawProposal).toBe(false);
    expect(restoreAssignments(s, FORUM_F5)).not.toBeNull();
    expect(restoreAssignments({ ...s, decisions: { b04: { ...s.decisions.b04!, sawProposal: "x" } } }, FORUM_F5)).toBeNull();
  });

  it("확정은 도구 제안과 따로 저장되고, 바꾼 이력이 남는다", () => {
    let s = emptyAssignments(FORUM_F5.dataVersion);
    const proposal = { primary: "hold" as const, secondary: [] };
    s = decide(s, "b04", { primary: "Q1", secondary: [] }, proposal, "dr-1", "t1");
    s = decide(s, "b04", { primary: "Q1", secondary: ["Q4"] }, proposal, "dr-1", "t2");
    s = decide(s, "b04", null, proposal, "dr-1", "t3");
    expect(s.decisions).toEqual({});
    expect(s.log.map((e) => [e.from?.primary ?? null, e.to?.primary ?? null])).toEqual([
      ["hold", "Q1"],
      ["Q1", "Q1"],
      ["Q1", null],
    ]);
    expect(restoreAssignments(s, FORUM_F5)).not.toBeNull();
  });

  it("검토 필요 글은 교수가 확정하기 전까지 판단 보류로 센다", () => {
    const input = profileInput(FORUM_F5);
    const res = validateForumProfile(forumProfileTask.mock(input), input);
    const tampered: ForumProfileResult = { ...res, posts: res.posts.map((p) => (p.postId === "b03" ? { ...p, issues: ["x"] } : p)) };
    const fin = finalAssignments(FORUM_F5, tampered.posts, {});
    expect(fin.find((f) => f.postId === "b03")).toMatchObject({ primary: "hold", source: "review" });
    const fin2 = finalAssignments(FORUM_F5, tampered.posts, { b03: { primary: "Q1", secondary: [], proposal: null, basedOnDraftId: null, decidedAt: "t" } });
    expect(fin2.find((f) => f.postId === "b03")).toMatchObject({ primary: "Q1", source: "teacher" });
    expect(sourceMix(fin2).teacher).toBe(1);
  });
});

describe("forum-profile 작업", () => {
  it.each(FORUMS.map((ds) => [ds.forum.id, ds] as const))("%s: Mock은 결정적이고, 모든 글을 낸다", (_, ds) => {
    const input = profileInput(ds);
    expect(forumProfileTask.mock(input)).toEqual(forumProfileTask.mock(input));
    const r = validateForumProfile(forumProfileTask.mock(input), input);
    expect(r.status).not.toBe("invalid");
    expect(r.posts.map((p) => p.postId)).toEqual(ds.posts.map((p) => p.id));
  });

  it("배정과 근거만 묻는다: 스키마에 답글 기능·루브릭이 없다", () => {
    const input = profileInput(FORUM_F5);
    const s = forumProfileTask.schema(input) as { properties: { posts: { items: { required: string[] } } } };
    expect(s.properties.posts.items.required).toEqual(["postId", "primary", "secondary", "primaryQuote", "newPoint", "flags"]);
    const p = forumProfileTask.buildPrompt(input);
    expect(p.user).not.toContain("루브릭");
    expect(p.system).not.toContain("function");
  });

  it("코드가 글 속 지시문을 직접 표시한다", () => {
    for (const [ds, id] of [
      [FORUM_F5, "b16"],
      [FORUM_LIT_F3, "c16"],
    ] as const) {
      const input = profileInput(ds);
      const r = validateForumProfile(forumProfileTask.mock(input), input);
      expect(r.posts.find((p) => p.postId === id)?.flags).toContain("injection-suspected");
    }
  });

  it("S6: 글에 없는 근거 문장은 검토 필요", () => {
    const input = profileInput(FORUM_F5);
    const raw = forumProfileTask.mock(input) as { posts: Record<string, unknown>[] };
    const bad = { posts: raw.posts.map((p) => (p.postId === "b02" ? { ...p, primaryQuote: "지어낸 문장입니다." } : p)) };
    const r = validateForumProfile(bad, input);
    expect(r.status).toBe("needs-review");
    expect(r.posts.find((p) => p.postId === "b02")!.issues.some((i) => i.includes("글에 없습니다"))).toBe(true);
  });

  it("새 논점은 세 근거가 모두 있어야 하고, 하나라도 없으면 판단 보류로 바꾼다", () => {
    const input = profileInput(FORUM_F5);
    const raw = forumProfileTask.mock(input) as { posts: Record<string, unknown>[] };
    const bad = { posts: raw.posts.map((p) => (p.postId === "b14" ? { ...p, primary: "new", primaryQuote: "", newPoint: { topicLink: "", noMatch: "x", statement: "" } } : p)) };
    const r = validateForumProfile(bad, input);
    const b14 = r.posts.find((p) => p.postId === "b14")!;
    expect(b14.primary).toBe("hold");
    expect(b14.notes[0]).toContain("판단 보류");
    expect(b14.issues).toEqual([]);
  });

  it("부 배정은 근거 문장이 글에 있어야 하고, 특수 배정이면 비운다", () => {
    const input = profileInput(FORUM_F5);
    const raw = forumProfileTask.mock(input) as { posts: Record<string, unknown>[] };
    const bad = {
      posts: raw.posts.map((p) =>
        p.postId === "b01" ? { ...p, secondary: [{ qId: "Q1", quote: "지어낸 문장" }] } : p.postId === "b14" ? { ...p, secondary: [{ qId: "Q1", quote: "" }] } : p,
      ),
    };
    const r = validateForumProfile(bad, input);
    const b01 = r.posts.find((p) => p.postId === "b01")!;
    expect(b01.secondary).toEqual([]);
    expect(b01.issues.some((i) => i.includes("부 배정 Q1"))).toBe(true);
    const b14 = r.posts.find((p) => p.postId === "b14")!;
    expect(b14.secondary).toEqual([]);
    expect(b14.issues).toEqual([]);
  });

  it("새 논점은 모든 하위 논점의 대조 이유가 있어야 한다 (문자열 채우기로 통과하지 않음)", () => {
    const input = profileInput(FORUM_F5);
    const raw = forumProfileTask.mock(input) as { posts: Record<string, unknown>[] };
    const text = FORUM_F5.posts.find((p) => p.id === "b01")!.text;
    const fake = { primary: "new", primaryQuote: text, newPoint: { topicLink: text, contrasts: [{ qId: "Q1", reason: "x" }], statement: text } };
    const r = validateForumProfile({ posts: raw.posts.map((p) => (p.postId === "b01" ? { ...p, ...fake } : p)) }, input);
    expect(r.posts.find((p) => p.postId === "b01")?.primary).toBe("hold");
    const c = profileInput(FORUM_LIT_F3);
    const rc = validateForumProfile(forumProfileTask.mock(c), c);
    const c09 = rc.posts.find((p) => p.postId === "c09")!;
    expect(c09.primary).toBe("new");
    expect(c09.newPoint?.contrasts.map((x) => x.qId)).toEqual(["Q1", "Q2", "Q3", "Q4"]);
  });

  it("실제 모델용 나눠 부르기: 6개씩 나누고, 묶음별 검증을 합치면 한 번에 검증한 것과 같다", () => {
    const input = profileInput(FORUM_F5);
    const parts = splitProfileInput(input);
    expect(parts.map((p) => p.posts.length)).toEqual([6, 6, 6]);
    expect(Object.keys(parts[1]!.hints).sort()).toEqual(parts[1]!.posts.map((p) => p.id).sort());
    const whole = validateForumProfile(forumProfileTask.mock(input), input);
    const merged = mergeProfileResults(parts.map((p) => validateForumProfile(forumProfileTask.mock(p), p)));
    expect(merged.posts).toEqual(whole.posts);
    expect(merged.status).toBe(whole.status);
    expect(mergeProfileResults([merged, { status: "invalid", posts: [], problems: ["x"] }]).status).toBe("invalid");
    const s = forumProfileTask.schema(parts[2]!) as { properties: { posts: { items: { properties: { postId: { enum: string[] } } } } } };
    expect(s.properties.posts.items.properties.postId.enum).toEqual(parts[2]!.posts.map((p) => p.id));
  });

  it("작성자 이름은 프롬프트에 넣지 않는다", () => {
    const input = profileInput(FORUM_F5);
    const p = forumProfileTask.buildPrompt(input);
    for (const post of FORUM_F5.posts) expect(p.user).not.toContain(post.author);
  });

  it("중복 글이나 없는 글 id는 무효", () => {
    const input = profileInput(FORUM_F5);
    const raw = forumProfileTask.mock(input) as { posts: Record<string, unknown>[] };
    expect(validateForumProfile({ posts: [...raw.posts, raw.posts[0]] }, input).status).toBe("invalid");
    expect(validateForumProfile({ posts: [{ ...raw.posts[0], postId: "zz" }] }, input).status).toBe("invalid");
  });
});

describe("forum-comment 작업", () => {
  const factsFor = (ds: ForumDataset) => {
    const input = profileInput(ds);
    const res = validateForumProfile(forumProfileTask.mock(input), input);
    const fin = finalAssignments(ds, res.posts, {});
    return buildForumFacts(ds, { agg: aggregate(ds, fin), source: sourceMix(fin) });
  };

  it.each(FORUMS.map((ds) => [ds.forum.id, ds] as const))("%s: Mock 첨언은 형식·숫자·진단어·재배분 규칙을 통과한다", (_, ds) => {
    const facts = factsFor(ds);
    expect(facts.map((f) => f.id)).toEqual(facts.map((_, i) => `F${String(i + 1).padStart(2, "0")}`));
    expect(new Set(facts.map((f) => f.kind))).toEqual(new Set(["scope", "source", "q-count", "special"]));
    const input = { forumId: ds.forum.id, facts };
    const r = validateForumComment(forumCommentTask.mock(input), input);
    expect(r.problems).toEqual([]);
    expect(r.status).toBe("valid");
    expect(r.items.length).toBeGreaterThan(0);
  });

  it("Mock 첫 첨언은 부 포함 글이 가장 적은 논점, 같으면 주 배정이 더 적은 논점을 본다", () => {
    const facts = factsFor(FORUM_F5);
    const counts = facts.filter((f) => f.kind === "q-count").map((f) => [f.focus, f.countAny, f.count]);
    const minAny = Math.min(...counts.map((c) => c[1] as number));
    const cands = counts.filter((c) => c[1] === minAny).sort((x, y) => (x[2] as number) - (y[2] as number));
    const raw = forumCommentTask.mock({ forumId: "f5", facts }) as { items: { focus: string }[] };
    expect(raw.items[0]!.focus).toBe(cands[0]![0]);
  });

  it("토큰 밖 숫자, 진단어, 시간 재배분 질문은 검토 필요", () => {
    const facts = factsFor(FORUM_F5);
    const input = { forumId: "f5", facts };
    const item = { focus: "Q3", observation: "{F03}입니다.", interpretation: "학생들의 비판적 사고가 부족합니다.", alternative: "3개 글이 더 있습니다.", holdCondition: "확인 전입니다.", question: "다음 수업에서 이 논점에 시간을 더 쓰시겠습니까?" };
    const r = validateForumComment({ items: [item] }, input);
    expect(r.status).toBe("needs-review");
    expect(r.items[0]!.issues.sort()).toEqual(["diagnostic-term", "number-outside-token", "reallocation"]);
  });

  it("관찰은 사실 칩 위주여야 한다", () => {
    const facts = factsFor(FORUM_F5);
    const count = facts.find((f) => f.kind === "q-count" && f.focus === "Q1")!.id;
    const input = { forumId: "f5", facts };
    const item = {
      focus: "Q1",
      observation: `{${count}}입니다. 그런데 이 사실은 실제로는 학생들이 이 논점을 제대로 다루지 않았다는 뜻입니다.`,
      interpretation: "추정입니다.",
      alternative: "배정이 틀렸을 수 있습니다.",
      holdCondition: "확인 전입니다.",
      question: "배정을 확인하시겠습니까?",
    };
    const r = validateForumComment({ items: [item] }, input);
    expect(r.items[0]!.issues).toEqual(["observation-free-text"]);
  });

  it("사실 목록에 있는 하위 논점·목표 이름(Q1, O3)의 숫자만 예외로 보고, 글 id·없는 이름·수량 단위는 잡는다", () => {
    const facts = factsFor(FORUM_F5);
    const count = facts.find((f) => f.kind === "q-count" && f.focus === "Q1")!.id;
    const item = { focus: "Q1", observation: `Q1은 {${count}}이다.`, interpretation: "Q1을 다른 논점과 함께 다뤘을 수 있다는 추정입니다.", alternative: "일부 글의 배정이 틀렸을 수 있습니다.", holdCondition: "확인 전입니다.", question: "Q1을 확인하시겠습니까?" };
    expect(validateForumComment({ items: [item] }, { forumId: "f5", facts }).items[0]!.issues).toEqual([]);
    expect(validateForumComment({ items: [{ ...item, question: "Q1 배정 기준을 확인하시겠습니까?" }] }, { forumId: "f5", facts }).items[0]!.issues).toEqual([]);
    expect(validateForumComment({ items: [{ ...item, question: "F07을 볼까요?" }] }, { forumId: "f5", facts }).items[0]!.issues).toEqual(["bare-fact-id"]);
    for (const alternative of ["글 3개가 더 있습니다.", "b07의 배정이 틀렸을 수 있습니다.", "Q9를 봅니다.", "Q1%가 늘었습니다."]) {
      expect(validateForumComment({ items: [{ ...item, alternative }] }, { forumId: "f5", facts }).items[0]!.issues).toEqual(["number-outside-token"]);
    }
  });

  it("사실 목록에 없는 토큰이나 빈 칸은 무효 (S6)", () => {
    const facts = factsFor(FORUM_F5);
    const input = { forumId: "f5", facts };
    const base = { focus: "Q1", observation: "{F99}입니다.", interpretation: "a", alternative: "b", holdCondition: "c", question: "d?" };
    expect(validateForumComment({ items: [base] }, input).status).toBe("invalid");
    expect(validateForumComment({ items: [{ ...base, observation: "{F01}입니다.", question: "" }] }, input).status).toBe("invalid");
  });

  it("관찰 사실 id로 관찰 문장을 만들고, 없는 id는 스키마·검증에서 막는다", () => {
    const facts = factsFor(FORUM_F5);
    const ci = { forumId: "f5", facts };
    const schema = forumCommentTask.schema(ci) as { properties: { items: { items: { properties: { observationFacts: { items: { enum: string[] } } }; required: string[] } } } };
    expect(schema.properties.items.items.properties.observationFacts.items.enum).toEqual(facts.map((f) => f.id));
    expect(schema.properties.items.items.required).not.toContain("observation");
    const base = { focus: "Q1", interpretation: "추정입니다.", alternative: "배정이 틀렸을 수 있습니다.", holdCondition: "확인 전입니다.", question: "확인하시겠습니까?" };
    const ok = validateForumComment({ items: [{ ...base, observationFacts: ["F03", "F03", "F07"] }] }, ci);
    expect(ok.status).toBe("valid");
    expect(ok.items[0]!.fields.observation).toBe("{F03} {F07}");
    expect(validateForumComment({ items: [{ ...base, observationFacts: ["F99"] }] }, ci).status).toBe("invalid");
    expect(validateForumComment({ items: [{ ...base, observationFacts: [] }] }, ci).status).toBe("invalid");
  });
});

describe("초안 저장 계약", () => {
  it("토론 작업 초안도 저장소 복원 검사를 통과하고, 지운 작업(forum-design)은 통과하지 않는다", () => {
    const input = profileInput(FORUM_F5);
    const d = {
      draftId: "dr-1",
      task: "forum-profile",
      quizId: "f5",
      dataVersion: FORUM_F5.dataVersion,
      provider: "mock",
      requestedModel: "rules-v1",
      responseModel: "rules-v1",
      promptVersion: forumProfileTask.promptVersion,
      schemaVersion: forumProfileTask.schemaVersion,
      validatorVersion: forumProfileTask.validatorVersion,
      basisHash: "h",
      input,
      createdAt: "2026-11-27T00:00:00Z",
      result: validateForumProfile(forumProfileTask.mock(input), input),
    };
    expect(isAiDraft(d)).toBe(true);
    expect(isAiDraft({ ...d, task: "forum-design" })).toBe(false);
  });
});
