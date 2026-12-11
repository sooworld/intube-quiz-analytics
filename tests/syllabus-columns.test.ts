// 문제별 개념 표의 열 = 강의계획서 개념 (docs/decisions.md U21).
// 기본 열은 퀴즈 데이터 그대로라 기존 저장값·AI 초안 basis가 바뀌지 않고, 교수가 계획서의 다른 개념을 열로 더할 수 있다.
import { describe, expect, it } from "vitest";
import { tagDraftBasis, tagDraftInput } from "@/lib/ai/tasks/tagDraft";
import { defaultQMatrix } from "@/lib/analysis/matrix";
import { getDataset } from "@/lib/data";
import { defaultProvenance } from "@/lib/state/aiRecords";
import { restoreStoredQMatrix, type QMatrixRestoreContext } from "@/lib/state/qmatrixStore";
import { columnConcepts, conceptPool, conceptsByWeek } from "@/lib/syllabus/columns";
import { getSyllabus } from "@/lib/syllabus/registry";

const ds = getDataset("quiz-w5")!;
const syl = getSyllabus(ds.quiz.courseId)!;
const pool = conceptPool(syl, ds.quiz.concepts);
const defaultIds = ds.quiz.concepts.map((c) => c.id);
const itemIds = new Set(ds.quiz.items.map((i) => i.id));
const ctx: QMatrixRestoreContext = { dataVersion: ds.dataVersion, itemIds, poolIds: new Set(pool.map((c) => c.id)), defaultConceptIds: defaultIds };
const q0 = defaultQMatrix(ds.quiz.items);

describe("열로 고를 수 있는 개념 = 강의계획서 개념", () => {
  it("계획서의 모든 개념이 계획서 순서로 있다", () => {
    expect(pool.map((c) => c.id)).toEqual(syl.concepts.map((c) => c.id));
    expect(pool.find((c) => c.id === "c-ds")!.name).toBe(syl.concepts.find((c) => c.id === "c-ds")!.name);
  });

  it("기본 열은 퀴즈 데이터의 개념과 같다(그래서 태그 초안 v1 basis가 그대로다)", () => {
    const cols = columnConcepts(pool, defaultIds);
    expect(cols).toEqual(ds.quiz.concepts);
    expect(tagDraftBasis(tagDraftInput(cols, ds.quiz.items))).toBe("046807a8ed2c80");
  });

  it("열 순서는 더한 순서가 아니라 계획서 순서다", () => {
    expect(columnConcepts(pool, ["c-ds", "c-hyp", "nope"]).map((c) => c.id)).toEqual(["c-hyp", "c-ds"]);
  });

  it("계획서가 없으면 퀴즈 개념만 고를 수 있다", () => {
    expect(conceptPool(null, ds.quiz.concepts)).toEqual(ds.quiz.concepts);
  });

  it("고르기 패널은 처음 배우는 주차별로 묶는다(여러 주차면 첫 주차)", () => {
    const groups = conceptsByWeek(syl, pool);
    expect(groups.map((g) => g.week)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(groups.find((g) => g.week === 1)!.concepts.map((c) => c.id)).toEqual(["c-hyp"]);
    expect(groups.find((g) => g.week === 5)!.concepts.map((c) => c.id)).toEqual(["c-clu", "c-dist"]);
    expect(groups.flatMap((g) => g.concepts)).toHaveLength(pool.length);
  });

  it("계획서에 없는 개념은 주차 없이 맨 뒤에 묶는다", () => {
    const extra = { id: "x-only", name: "퀴즈에만", description: "" };
    const groups = conceptsByWeek(syl, [extra, ...pool]);
    expect(groups.at(-1)).toEqual({ week: null, concepts: [extra] });
    expect(conceptsByWeek(null, ds.quiz.concepts)).toEqual([{ week: null, concepts: ds.quiz.concepts }]);
  });
});

describe("Q-matrix 저장값 복원", () => {
  const stored = (extra: object) => ({ dataVersion: ds.dataVersion, qmatrix: q0, provenance: defaultProvenance(itemIds), ...extra });

  it("열 기록 전에 저장한 값은 퀴즈 기본 열로 읽는다", () => {
    expect(restoreStoredQMatrix(stored({}), ctx)!.conceptIds).toEqual(defaultIds);
  });

  it("계획서에서 더한 열과 그 열의 태그를 복원한다", () => {
    const qmatrix = { ...q0, [ds.quiz.items[0]!.id]: ["c-hyp", "c-ds"] };
    const r = restoreStoredQMatrix(stored({ qmatrix, conceptIds: [...defaultIds, "c-ds"] }), ctx)!;
    expect(r.conceptIds).toEqual([...defaultIds, "c-ds"]);
    expect(r.qmatrix[ds.quiz.items[0]!.id]).toEqual(["c-hyp", "c-ds"]);
  });

  it("계획서 밖 개념이 열에 있거나, 태그가 열 밖 개념이면 버린다", () => {
    expect(restoreStoredQMatrix(stored({ conceptIds: [...defaultIds, "x-unknown"] }), ctx)).toBeNull();
    const qmatrix = { ...q0, [ds.quiz.items[0]!.id]: ["c-ds"] };
    expect(restoreStoredQMatrix(stored({ qmatrix }), ctx)).toBeNull();
    expect(restoreStoredQMatrix(stored({ dataVersion: "old" }), ctx)).toBeNull();
  });

  it("기본 열을 그 열의 태그와 함께 뺀 값을 복원한다", () => {
    const qmatrix = Object.fromEntries(Object.entries(q0).map(([k, v]) => [k, v.filter((c) => c !== "c-dist")]));
    const r = restoreStoredQMatrix(stored({ qmatrix, conceptIds: defaultIds.filter((c) => c !== "c-dist") }), ctx)!;
    expect(r.conceptIds).not.toContain("c-dist");
  });
});
