// AI 초안·반영 기록의 저장 계약 (docs/decisions.md §8.2). 순수 함수만 둔다(복원 검증·테스트용).
// 초안은 불변·누적이고, 확정 기록(태그 출처·요약)은 근거 초안 id를 가리킨다.
import { AI_TASK_IDS, type AiTaskId } from "../ai/task";
import type { SuggestionStatus } from "../ai/types";
import type { ItemId } from "../types";

export interface AiDraft<I = unknown, V extends { status: SuggestionStatus } = { status: SuggestionStatus }> {
  draftId: string;
  task: AiTaskId;
  quizId: string;
  dataVersion: string;
  /** 만든 당시의 제공자 id. 지금은 고를 수 없는 제공자(2026-11-11에 뺀 lg 등)일 수 있다 */
  provider: string;
  requestedModel: string;
  responseModel: string | null;
  promptVersion: string;
  schemaVersion: string;
  validatorVersion: string;
  /** 작업 입력의 최신성. 지금 입력과 다르면 반영을 막는다 */
  basisHash: string;
  /** 당시 근거를 다시 읽는 데 필요한 입력 */
  input: I;
  createdAt: string;
  result: V;
}

export interface StoredDrafts {
  dataVersion: string;
  drafts: AiDraft[];
  /** 읽을 수 없는 기록. 지우지 않고 그대로 보존한다 */
  unreadable: unknown[];
}

export type TagProvenanceSource = "default" | "ai" | "ai-edited" | "manual";

export interface ItemProvenance {
  source: TagProvenanceSource;
  basedOnDraftId?: string;
}

export type QProvenance = Record<ItemId, ItemProvenance>;

export interface SummaryFinal {
  dataVersion: string;
  basedOnDraftId: string;
  basisHash: string;
  sections: { heading: string; sentences: string[] }[];
  savedAt: string;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === "string";
const isStrArr = (x: unknown): x is string[] => Array.isArray(x) && x.every(isStr);
const STATUSES: SuggestionStatus[] = ["valid", "needs-review", "invalid"];

export function isAiDraft(x: unknown): x is AiDraft {
  if (!isObj(x)) return false;
  return (
    isStr(x.draftId) &&
    AI_TASK_IDS.includes(x.task as AiTaskId) &&
    isStr(x.quizId) &&
    isStr(x.dataVersion) &&
    isStr(x.provider) &&
    isStr(x.requestedModel) &&
    (x.responseModel === null || isStr(x.responseModel)) &&
    isStr(x.promptVersion) &&
    isStr(x.schemaVersion) &&
    isStr(x.validatorVersion) &&
    isStr(x.basisHash) &&
    "input" in x &&
    isStr(x.createdAt) &&
    isObj(x.result) &&
    STATUSES.includes(x.result.status as SuggestionStatus)
  );
}

/**
 * 초안 저장소 복원. 형식이 틀린 항목은 버리지 않고 unreadable로 옮겨 보존한다.
 * 데이터 버전이 다른 초안도 지우지 않는다(근거 기록이므로). 화면은 지금 dataVersion의 초안만 쓴다.
 */
export function restoreDrafts(raw: unknown, dataVersion: string): StoredDrafts | null {
  if (!isObj(raw) || !Array.isArray(raw.drafts)) return null;
  const drafts: AiDraft[] = [];
  const unreadable: unknown[] = Array.isArray(raw.unreadable) ? [...raw.unreadable] : [];
  for (const d of raw.drafts) (isAiDraft(d) ? drafts : unreadable).push(d as AiDraft);
  return { dataVersion, drafts, unreadable };
}

export function restoreProvenance(raw: unknown, itemIds: Iterable<ItemId>): QProvenance | null {
  const out: QProvenance = {};
  const src = isObj(raw) ? raw : {};
  for (const id of itemIds) {
    const p = src[id];
    if (p === undefined) {
      out[id] = { source: "default" };
      continue;
    }
    if (!isObj(p) || !["default", "ai", "ai-edited", "manual"].includes(p.source as string)) return null;
    if (p.basedOnDraftId !== undefined && !isStr(p.basedOnDraftId)) return null;
    out[id] = p.basedOnDraftId ? { source: p.source as TagProvenanceSource, basedOnDraftId: p.basedOnDraftId } : { source: p.source as TagProvenanceSource };
  }
  return out;
}

export function defaultProvenance(itemIds: Iterable<ItemId>): QProvenance {
  return Object.fromEntries([...itemIds].map((id) => [id, { source: "default" as const }]));
}

/** 체크 칸을 직접 바꿨을 때의 출처 */
export function editedProvenance(p: ItemProvenance | undefined): ItemProvenance {
  if (p && (p.source === "ai" || p.source === "ai-edited")) return { source: "ai-edited", basedOnDraftId: p.basedOnDraftId };
  return { source: "manual" };
}

export function restoreSummaryFinal(raw: unknown, dataVersion: string): SummaryFinal | null {
  if (!isObj(raw) || raw.dataVersion !== dataVersion || !isStr(raw.basedOnDraftId) || !isStr(raw.basisHash) || !isStr(raw.savedAt) || !Array.isArray(raw.sections)) return null;
  for (const s of raw.sections) if (!isObj(s) || !isStr(s.heading) || !isStrArr(s.sentences)) return null;
  return raw as unknown as SummaryFinal;
}
