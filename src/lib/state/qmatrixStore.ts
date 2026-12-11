// 문제별 개념(Q-matrix) 저장값 복원 (docs/decisions.md §8.2, U21). 순수 함수.
import type { ConceptId, ItemId, QMatrix } from "../types";
import { restoreProvenance, type QProvenance } from "./aiRecords";

export interface StoredQMatrix {
  dataVersion: string;
  qmatrix: QMatrix;
  /** 문항별 태그 출처 (§8.2). 없으면 모두 default */
  provenance: QProvenance;
  /** 표의 열(강의계획서 개념에서 고른 것, U21). 열 기록 전에 저장한 값은 퀴즈 기본 개념으로 읽는다 */
  conceptIds: ConceptId[];
}

export interface QMatrixRestoreContext {
  dataVersion: string;
  itemIds: Set<ItemId>;
  /** 열로 고를 수 있는 개념 id (계획서 개념) */
  poolIds: Set<ConceptId>;
  /** 퀴즈 데이터의 기본 열 */
  defaultConceptIds: ConceptId[];
}

function isStringArray(x: unknown): x is string[] {
  return Array.isArray(x) && x.every((v) => typeof v === "string");
}

/** 데이터 버전이 다르거나, 열에 계획서 밖 개념이 있거나, 태그가 열 밖 개념이면 null(버리고 기본값) */
export function restoreStoredQMatrix(raw: unknown, ctx: QMatrixRestoreContext): StoredQMatrix | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<StoredQMatrix>;
  if (r.dataVersion !== ctx.dataVersion || !r.qmatrix || typeof r.qmatrix !== "object") return null;
  let conceptIds: ConceptId[];
  if (r.conceptIds === undefined) conceptIds = [...ctx.defaultConceptIds];
  else if (isStringArray(r.conceptIds) && r.conceptIds.every((id) => ctx.poolIds.has(id))) conceptIds = [...new Set(r.conceptIds)];
  else return null;
  const cols = new Set(conceptIds);
  const q: QMatrix = {};
  for (const id of ctx.itemIds) {
    const tags = (r.qmatrix as Record<string, unknown>)[id];
    if (!isStringArray(tags) || !tags.every((t) => cols.has(t))) return null;
    q[id] = [...new Set(tags)];
  }
  const provenance = restoreProvenance((r as { provenance?: unknown }).provenance, ctx.itemIds);
  if (!provenance) return null;
  return { dataVersion: ctx.dataVersion, qmatrix: q, provenance, conceptIds };
}
