"use client";
// 토론 화면 공통 상태: 데이터셋 + 교수 배정 확정 + AI 초안 (이 브라우저 localStorage, 버전 검사).
// 도구 결과(초안)는 불변·누적이고, 교수 배정 확정은 따로 저장한다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import type { ForumCommentResult } from "../ai/tasks/forumComment";
import type { ForumProfileResult } from "../ai/tasks/forumProfile";
import { emptyAssignments, restoreAssignments, type TeacherAssignments } from "../forum/state";
import type { ForumDataset } from "../forum/types";
import { restoreDrafts, type AiDraft, type StoredDrafts } from "./aiRecords";
import { storageKey, useVersionedStorage } from "./storage";

interface ForumContextValue {
  ds: ForumDataset;
  ready: boolean;
  assignments: TeacherAssignments;
  /** 최신 값 위에 바꾼다(빠르게 여러 번 눌러도 덮어쓰지 않게) */
  updateAssignments: (f: (s: TeacherAssignments) => TeacherAssignments) => boolean;
  drafts: AiDraft[];
  addDraft: (d: AiDraft) => boolean;
  latestProfile: AiDraft<unknown, ForumProfileResult> | null;
  latestComment: AiDraft<unknown, ForumCommentResult> | null;
  /** 형식 오류(invalid)까지 포함한 마지막 실행. 쓸 수 있는 초안과 다르면 화면이 알린다 (Codex 구현 검토 8) */
  latestProfileAttempt: AiDraft<unknown, ForumProfileResult> | null;
  latestCommentAttempt: AiDraft<unknown, ForumCommentResult> | null;
  /** 교수 기록이나 초안을 브라우저에 쓰지 못해 이번 세션에만 있는 상태 (Codex 구현 검토 9) */
  sessionOnly: boolean;
}

const Ctx = createContext<ForumContextValue | null>(null);

function latest<T>(drafts: AiDraft[], task: string, includeInvalid = false): T | null {
  const xs = drafts.filter((d) => d.task === task && (includeInvalid || d.result.status !== "invalid"));
  return (xs[xs.length - 1] as unknown as T) ?? null;
}

export function ForumProvider({ dataset, children }: { dataset: ForumDataset; children: ReactNode }) {
  const id = dataset.forum.id;
  const v = dataset.dataVersion;

  const as = useVersionedStorage<TeacherAssignments>(
    storageKey(id, "forum-assignments"),
    useMemo(() => (raw: unknown) => restoreAssignments(raw, dataset), [dataset]),
    useMemo(() => emptyAssignments(v), [v]),
    { onInvalid: "keep" },
  );
  const dr = useVersionedStorage<StoredDrafts>(
    storageKey(id, "ai-drafts"),
    useMemo(() => (raw: unknown) => restoreDrafts(raw, v), [v]),
    useMemo(() => ({ dataVersion: v, drafts: [], unreadable: [] }), [v]),
    { onInvalid: "keep" },
  );

  const latestAs = useRef(as.value);
  useEffect(() => {
    latestAs.current = as.value;
  }, [as.value]);
  const saveAs = as.save;
  const updateAssignments = useCallback(
    (f: (s: TeacherAssignments) => TeacherAssignments) => {
      const next = f(latestAs.current);
      latestAs.current = next;
      return saveAs(next);
    },
    [saveAs],
  );

  const latestDr = useRef(dr.value);
  useEffect(() => {
    latestDr.current = dr.value;
  }, [dr.value]);
  const saveDr = dr.save;
  const addDraft = useCallback(
    (d: AiDraft) => {
      const next = { ...latestDr.current, drafts: [...latestDr.current.drafts, d] };
      latestDr.current = next;
      return saveDr(next);
    },
    [saveDr],
  );

  const drafts = useMemo(() => dr.value.drafts.filter((d) => d.dataVersion === v && d.quizId === id), [dr.value, v, id]);

  const value: ForumContextValue = {
    ds: dataset,
    ready: as.ready && dr.ready,
    assignments: as.value,
    updateAssignments,
    drafts,
    addDraft,
    latestProfile: latest(drafts, "forum-profile"),
    latestComment: latest(drafts, "forum-comment"),
    latestProfileAttempt: latest(drafts, "forum-profile", true),
    latestCommentAttempt: latest(drafts, "forum-comment", true),
    sessionOnly: [as.status, dr.status].includes("session-only"),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useForum(): ForumContextValue {
  const x = useContext(Ctx);
  if (!x) throw new Error("useForum은 ForumProvider 안에서만 쓸 수 있습니다");
  return x;
}
