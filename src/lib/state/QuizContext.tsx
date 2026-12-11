"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { buildMatrix, defaultQMatrix, hashQMatrix, type ResponseMatrix } from "../analysis/matrix";
import { columnConcepts, conceptPool } from "../syllabus/columns";
import { getSyllabus } from "../syllabus/registry";
import type { Concept, ConceptId, Item, QMatrix, QuizDataset, Student, StudentId } from "../types";
import {
  defaultProvenance,
  restoreDrafts,
  restoreSummaryFinal,
  type AiDraft,
  type QProvenance,
  type StoredDrafts,
  type SummaryFinal,
} from "./aiRecords";
import { restoreStoredQMatrix, type StoredQMatrix } from "./qmatrixStore";
import { storageKey, useVersionedStorage, type StorageStatus } from "./storage";

export interface SavedGroup {
  name: string;
  studentIds: StudentId[];
  /** 알고리즘 결과 그대로인지, 교수가 수정했는지 */
  source: "algorithm" | "edited";
  conceptId?: string;
}

export interface GroupDecision {
  dataVersion: string;
  qmatrixHash: string;
  savedAt: string;
  status: "saved" | "deferred" | "rejected";
  mode: "concept" | "cluster" | "density" | "none";
  settings: { threshold?: number; k?: number; eps?: number; minPts?: number };
  reason?: string;
  groups: SavedGroup[];
}

interface QuizContextValue {
  ds: QuizDataset;
  m: ResponseMatrix;
  /** 문제별 개념 표의 열(저장된 것). 분석은 이 개념들로 계산한다 (U21) */
  concepts: Concept[];
  /** 열로 고를 수 있는 개념: 강의계획서의 학습 개념 전체 */
  conceptOptions: Concept[];
  /** 퀴즈 데이터의 기본 열 */
  defaultConceptIds: ConceptId[];
  itemById: Map<string, Item>;
  studentById: Map<string, Student>;
  conceptById: Map<string, Concept>;
  defaultQ: QMatrix;
  qmatrix: QMatrix;
  qmatrixHash: string;
  isDefaultQ: boolean;
  qStatus: StorageStatus;
  qReady: boolean;
  /** 문항별 출처: AI 초안 반영 기록 */
  qprovenance: QProvenance;
  saveQMatrix: (q: QMatrix, provenance: QProvenance, conceptIds: ConceptId[]) => void;
  resetQMatrix: () => void;
  decision: GroupDecision | null;
  dStatus: StorageStatus;
  dReady: boolean;
  saveDecision: (d: GroupDecision) => void;
  clearDecision: () => void;
  /** 저장된 그룹안의 입력(데이터·Q-matrix)이 지금과 다르면 true */
  decisionStale: boolean;
  /** 지금 데이터 버전의 AI 초안 (불변·누적, 오래된 것부터) */
  drafts: AiDraft[];
  draftsReady: boolean;
  /** 읽을 수 없어 보존만 하는 기록 수 */
  unreadableDrafts: number;
  /** 초안을 추가한다. 브라우저 저장소에 실제로 썼으면 true (false면 반영을 막는다) */
  addDraft: (d: AiDraft) => boolean;
  summaryFinal: SummaryFinal | null;
  saveSummaryFinal: (f: SummaryFinal) => boolean;
  clearSummaryFinal: () => void;
}

const Ctx = createContext<QuizContextValue | null>(null);

function isStringArray(x: unknown): x is string[] {
  return Array.isArray(x) && x.every((v) => typeof v === "string");
}

export function QuizProvider({ dataset, children }: { dataset: QuizDataset; children: ReactNode }) {
  const m = useMemo(() => buildMatrix(dataset), [dataset]);
  // 열로 고를 수 있는 개념은 강의계획서에서 온다. 퀴즈 데이터의 개념은 기본 열이다 (U21)
  const conceptOptions = useMemo(() => conceptPool(getSyllabus(dataset.quiz.courseId), dataset.quiz.concepts), [dataset]);
  const poolIds = useMemo(() => new Set(conceptOptions.map((c) => c.id)), [conceptOptions]);
  const defaultConceptIds = useMemo(() => dataset.quiz.concepts.map((c) => c.id), [dataset]);
  const defaultQ = useMemo(() => defaultQMatrix(dataset.quiz.items), [dataset]);
  const itemIds = useMemo(() => new Set(dataset.quiz.items.map((i) => i.id)), [dataset]);
  const studentIds = useMemo(() => new Set(dataset.students.map((s) => s.id)), [dataset]);

  const validateQ = useMemo(
    () => (raw: unknown) => restoreStoredQMatrix(raw, { dataVersion: dataset.dataVersion, itemIds, poolIds, defaultConceptIds }),
    [dataset.dataVersion, itemIds, poolIds, defaultConceptIds],
  );

  const validateD = useMemo(
    () =>
      (raw: unknown): GroupDecision | null => {
        if (!raw || typeof raw !== "object") return null;
        const d = raw as Partial<GroupDecision>;
        if (d.dataVersion !== dataset.dataVersion) return null;
        if (typeof d.qmatrixHash !== "string" || typeof d.savedAt !== "string") return null;
        if (!["saved", "deferred", "rejected"].includes(d.status as string)) return null;
        if (!["concept", "cluster", "density", "none"].includes(d.mode as string)) return null;
        if (!Array.isArray(d.groups)) return null;
        for (const g of d.groups) {
          if (!g || typeof g.name !== "string" || !isStringArray(g.studentIds)) return null;
          if (!g.studentIds.every((s) => studentIds.has(s))) return null;
          if (g.source !== "algorithm" && g.source !== "edited") return null;
        }
        return d as GroupDecision;
      },
    [dataset.dataVersion, studentIds],
  );

  const fallbackQ = useMemo<StoredQMatrix>(
    () => ({ dataVersion: dataset.dataVersion, qmatrix: defaultQ, provenance: defaultProvenance(itemIds), conceptIds: defaultConceptIds }),
    [dataset.dataVersion, defaultQ, itemIds, defaultConceptIds],
  );
  const q = useVersionedStorage<StoredQMatrix>(storageKey(dataset.quiz.id, "qmatrix"), validateQ, fallbackQ);
  const d = useVersionedStorage<GroupDecision | null>(storageKey(dataset.quiz.id, "groups"), validateD, null);

  const validateDrafts = useMemo(() => (raw: unknown) => restoreDrafts(raw, dataset.dataVersion), [dataset.dataVersion]);
  const fallbackDrafts = useMemo<StoredDrafts>(() => ({ dataVersion: dataset.dataVersion, drafts: [], unreadable: [] }), [dataset.dataVersion]);
  const dr = useVersionedStorage<StoredDrafts>(storageKey(dataset.quiz.id, "ai-drafts"), validateDrafts, fallbackDrafts, { onInvalid: "keep" });

  const validateS = useMemo(() => (raw: unknown) => restoreSummaryFinal(raw, dataset.dataVersion), [dataset.dataVersion]);
  const sf = useVersionedStorage<SummaryFinal | null>(storageKey(dataset.quiz.id, "summary"), validateS, null);

  const currentDrafts = useMemo(() => dr.value.drafts.filter((x) => x.dataVersion === dataset.dataVersion && x.quizId === dataset.quiz.id), [dr.value, dataset.dataVersion, dataset.quiz.id]);

  const qmatrix = q.value.qmatrix;
  const qmatrixHash = useMemo(() => hashQMatrix(qmatrix), [qmatrix]);
  const defaultHash = useMemo(() => hashQMatrix(defaultQ), [defaultQ]);
  const concepts = useMemo(() => columnConcepts(conceptOptions, q.value.conceptIds), [conceptOptions, q.value.conceptIds]);
  const defaultColumns = concepts.length === defaultConceptIds.length && concepts.every((c) => defaultConceptIds.includes(c.id));

  const value: QuizContextValue = {
    ds: dataset,
    m,
    concepts,
    conceptOptions,
    defaultConceptIds,
    itemById: useMemo(() => new Map(dataset.quiz.items.map((i) => [i.id, i])), [dataset]),
    studentById: useMemo(() => new Map(dataset.students.map((s) => [s.id, s])), [dataset]),
    // 이름 찾기는 계획서 개념 전체에서 한다(편집 중에 더한 열도 이름이 보이게)
    conceptById: useMemo(() => new Map(conceptOptions.map((c) => [c.id, c])), [conceptOptions]),
    defaultQ,
    qmatrix,
    qmatrixHash,
    isDefaultQ: qmatrixHash === defaultHash && defaultColumns,
    qStatus: q.status,
    qReady: q.ready,
    qprovenance: q.value.provenance,
    saveQMatrix: (next, provenance, conceptIds) =>
      q.save({ dataVersion: dataset.dataVersion, qmatrix: next, provenance, conceptIds: columnConcepts(conceptOptions, conceptIds).map((c) => c.id) }),
    resetQMatrix: q.clear,
    decision: d.value,
    dStatus: d.status,
    dReady: d.ready,
    saveDecision: d.save,
    clearDecision: d.clear,
    decisionStale: !!d.value && (d.value.qmatrixHash !== qmatrixHash || d.value.dataVersion !== dataset.dataVersion),
    drafts: currentDrafts,
    draftsReady: dr.ready,
    unreadableDrafts: dr.value.unreadable.length,
    addDraft: (draft) => dr.save({ ...dr.value, drafts: [...dr.value.drafts, draft] }),
    summaryFinal: sf.value,
    saveSummaryFinal: sf.save,
    clearSummaryFinal: sf.clear,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useQuiz(): QuizContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useQuiz는 QuizProvider 안에서만 쓸 수 있습니다");
  return v;
}
