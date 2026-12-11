// AI 초안·반영 기록의 저장 계약 테스트 (docs/decisions.md §8.2).
import { describe, expect, it } from "vitest";
import { editedProvenance, restoreDrafts, restoreProvenance, restoreSummaryFinal, type AiDraft } from "@/lib/state/aiRecords";

const draft = (over: Partial<AiDraft> = {}): AiDraft => ({
  draftId: "dr-1",
  task: "tag-draft",
  quizId: "quiz-w5",
  dataVersion: "v1",
  provider: "mock",
  requestedModel: "rules-v1",
  responseModel: "rules-v1",
  promptVersion: "tag-draft-v1",
  schemaVersion: "1",
  validatorVersion: "1",
  basisHash: "h",
  input: {},
  createdAt: "2026-11-10T00:00:00.000Z",
  result: { status: "valid" },
  ...over,
});

describe("초안 저장소", () => {
  it("읽을 수 없는 항목은 버리지 않고 unreadable로 옮긴다. 다른 데이터 버전 초안도 지우지 않는다", () => {
    const r = restoreDrafts({ drafts: [draft(), { junk: 1 }, draft({ draftId: "dr-2", dataVersion: "old" })], unreadable: ["earlier"] }, "v1")!;
    expect(r.drafts.map((d) => d.draftId)).toEqual(["dr-1", "dr-2"]);
    expect(r.unreadable).toEqual(["earlier", { junk: 1 }]);
  });

  it("drafts 배열이 없으면 복원 실패(저장 훅이 원문을 따로 보존)", () => {
    expect(restoreDrafts({ nope: true }, "v1")).toBeNull();
  });

  it("지금은 고를 수 없는 제공자(2026-11-11에 뺀 lg)의 초안도 읽는다. 제공자가 문자열이 아니면 읽을 수 없다", () => {
    const r = restoreDrafts({ drafts: [draft({ draftId: "dr-lg", provider: "lg", requestedModel: "k-exaone_v2.5" }), { ...draft({ draftId: "dr-bad" }), provider: 7 }] }, "v1")!;
    expect(r.drafts.map((d) => d.draftId)).toEqual(["dr-lg"]);
    expect(r.unreadable).toHaveLength(1);
  });

  it("없앤 작업(2026-11-27에 뺀 개념 관계 초안)의 초안은 지우지 않고 unreadable로 보존한다", () => {
    const old = { ...draft({ draftId: "dr-rel" }), task: "relation-draft" };
    const r = restoreDrafts({ drafts: [draft(), old] }, "v1")!;
    expect(r.drafts.map((d) => d.draftId)).toEqual(["dr-1"]);
    expect(r.unreadable).toEqual([old]);
  });
});

describe("Q-matrix 출처", () => {
  it("출처가 없으면 default로 채우고, 틀린 값이면 복원 실패", () => {
    expect(restoreProvenance(undefined, ["q1"])).toEqual({ q1: { source: "default" } });
    expect(restoreProvenance({ q1: { source: "ai", basedOnDraftId: "dr-1" } }, ["q1", "q2"])).toEqual({ q1: { source: "ai", basedOnDraftId: "dr-1" }, q2: { source: "default" } });
    expect(restoreProvenance({ q1: { source: "robot" } }, ["q1"])).toBeNull();
  });

  it("직접 고치면 AI 반영 문항은 ai-edited(근거 초안 유지), 나머지는 manual", () => {
    expect(editedProvenance({ source: "ai", basedOnDraftId: "dr-1" })).toEqual({ source: "ai-edited", basedOnDraftId: "dr-1" });
    expect(editedProvenance({ source: "default" })).toEqual({ source: "manual" });
    expect(editedProvenance(undefined)).toEqual({ source: "manual" });
  });
});

describe("요약 확정본", () => {
  it("형식과 데이터 버전을 검사한다", () => {
    const f = { dataVersion: "v1", basedOnDraftId: "dr-1", basisHash: "h", sections: [{ heading: "전체 요약", sentences: ["{F01}"] }], savedAt: "t" };
    expect(restoreSummaryFinal(f, "v1")).toEqual(f);
    expect(restoreSummaryFinal({ ...f, sections: [{ heading: 1 }] }, "v1")).toBeNull();
    expect(restoreSummaryFinal(f, "v2")).toBeNull();
  });
});
