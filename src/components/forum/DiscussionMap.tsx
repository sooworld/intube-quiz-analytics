"use client";
// 논의 지도 (bc-methodology.md T4·T7·T8, b0-prereg.md §0·§5·§7). 주제 ↔ 글의 연관을 하위 논점별 글 수로 보이고, 그 위에 첨언을 붙인다(U24).
// 버튼을 누른 뒤에만 분석한다. 집중·공백·확장을 글 수와 작성자 수로 함께 보이고, 주 배정과 부 배정 포함 수를 나란히 둔다.
// "공백" 대신 "확인된 글 0건 (현재 배정 기준)"으로 쓴다.
import Link from "next/link";
import { useMemo, useState } from "react";
import { AiRunStatus } from "@/components/ai/AiRunStatus";
import { InfoTip } from "@/components/moodle/InfoTip";
import { CaveatNote } from "@/components/moodle/PageParts";
import { COMMENT_FIELD_LABEL, COMMENT_FIELDS, forumCommentBasis, forumCommentTask, type ForumCommentInput } from "@/lib/ai/tasks/forumComment";
import { forumProfileTask, mergeProfileResults, splitProfileInput, type ForumProfileInput } from "@/lib/ai/tasks/forumProfile";

import { useDraftRun } from "@/lib/ai/useDraftRun";
import { SPECIAL_TARGET_LABEL } from "@/lib/forum/types";
import { formatDateTime } from "@/lib/format";
import { FactText, factPlain, GuessMark, qText, ToolLabel } from "./parts";
import { useDiscussion } from "./useDiscussion";

const PROFILE_SPLIT = { split: (i: ForumProfileInput) => splitProfileInput(i), merge: mergeProfileResults };

export function DiscussionMap() {
  const d = useDiscussion();
  const { ds, ready, profile, agg, mix, facts } = d;
  // 실제 모델은 글을 PROFILE_BATCH개씩 나눠 부른다(2026-11-26 LG 실연에서 한 번에 18개는 시간 초과)
  const run = useDraftRun(forumProfileTask, { quizId: ds.forum.id, dataVersion: ds.dataVersion, addDraft: d.addDraft }, PROFILE_SPLIT);
  const cRun = useDraftRun(forumCommentTask, { quizId: ds.forum.id, dataVersion: ds.dataVersion, addDraft: d.addDraft });
  const cInput: ForumCommentInput = useMemo(() => ({ forumId: ds.forum.id, facts }), [ds.forum.id, facts]);
  const cBasis = useMemo(() => forumCommentBasis(cInput), [cInput]);
  const comment = d.latestComment && d.latestComment.basisHash === cBasis ? d.latestComment : null;
  const [copied, setCopied] = useState<string | null>(null);

  const lastFailed = d.latestProfileAttempt && d.latestProfileAttempt.result.status === "invalid" && d.latestProfileAttempt.draftId !== profile?.draftId ? d.latestProfileAttempt : null;
  const lastFailedComment = d.latestCommentAttempt && d.latestCommentAttempt.result.status === "invalid" && d.latestCommentAttempt.draftId !== comment?.draftId ? d.latestCommentAttempt : null;
  const scale = Math.max(1, ...agg.questions.map((q) => q.anyPosts));

  const copyComment = async () => {
    if (!comment) return;
    const tag = comment.provider === "mock" ? "규칙 기반 예시 해석 · 미검증" : `AI 추정 · 미검증 · ${comment.responseModel ?? comment.requestedModel}`;
    const body = comment.result.items
      .map((it, k) => [`${k + 1}. (${it.focus})`, ...COMMENT_FIELDS.map((f) => `- ${COMMENT_FIELD_LABEL[f]}: ${factPlain(it.fields[f], facts)}`)].join("\n"))
      .join("\n\n");
    const text = `[${ds.forum.name} 첨언 초안 · 합성 글 · ${tag}]\n[숫자가 든 구절만 코드가 계산한 사실이고, 나머지 문장은 모두 ${tag}입니다]\n\n${body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied("복사했습니다.");
    } catch {
      setCopied("복사하지 못했습니다. 브라우저가 클립보드 접근을 막았습니다.");
    }
  };

  return (
    <div className="stack">
      {d.sessionOnly || run.unsaved || cRun.unsaved ? <CaveatNote>브라우저 저장소를 쓸 수 없어 이번 세션에만 반영됩니다. 새로고침하면 사라집니다.</CaveatNote> : null}
      <section className="card" aria-labelledby="dmap-run">
        <h2 className="card-title" id="dmap-run">
          논의 구조
          <InfoTip label="논의 구조">
            <span>
              글마다 하위 논점에 배정합니다. <strong>주 배정</strong>은 글의 중심 주장이 답하는 논점이고, <strong>부 배정</strong>은 근거 문장이 있는 다른 논점입니다. 주 배정이 0건이라고 논의가 없었던 것은 아닙니다.
              새 논점 후보는 주제와의 연결·모든 논점과의 대조·새 논점 서술의 세 근거가 다 있을 때만 셉니다. 검토가 필요한 글은 교수가 확정하기 전까지 판단 보류로 셉니다.
            </span>
          </InfoTip>
        </h2>
        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={() => void run.run(d.input, d.basis)} disabled={run.busy || !ready}>
            {profile ? "분석 다시 실행" : "분석 실행"}
          </button>
          <span className="small muted">{run.modelLabel}</span>
          {profile ? <ToolLabel provider={profile.provider} model={profile.responseModel} /> : null}
        </div>
        {run.busy && run.progress ? <p className="small" style={{ margin: 0 }}>글 묶음 {run.progress.done + 1}/{run.progress.total} 분석 중</p> : null}
        <AiRunStatus busy={run.busy} wait={run.wait} error={run.error} retryable={run.retryable} idleMessage={profile ? null : "버튼을 누르면 이 토론의 글만 분석합니다."} onRetry={() => void run.run(d.input, d.basis)} />
        {d.staleProfile ? <CaveatNote>글이나 과제가 바뀌어 이전 분석은 쓰지 않습니다. 다시 실행하세요.</CaveatNote> : null}
        {lastFailed ? (
          <CaveatNote>
            마지막 실행({formatDateTime(lastFailed.createdAt)})은 형식 오류라 쓰지 않았습니다{profile ? ` · 아래는 ${formatDateTime(profile.createdAt)} 결과입니다` : ""}.
          </CaveatNote>
        ) : null}

        {profile ? (
          <>
            <p className="small">
              배정 기준: 교수 확정 <strong>{mix.teacher}</strong> · 도구 제안 그대로 <strong>{mix.proposed}</strong> · 검토 필요라 보류 <strong>{mix.review}</strong> (글 {agg.totalPosts}개, 작성자 {agg.totalAuthors}명, 스레드 {agg.threads}개){" "}
              <Link href={`/forum/${ds.forum.id}/posts/`}>글별 근거에서 확정하기</Link>
            </p>
            <div className="legend" aria-hidden="true">
              <span><span className="legend-swatch" style={{ background: "var(--series-1)" }} />주 배정</span>
              <span><span className="legend-swatch" style={{ background: "var(--seq-2)" }} />부 배정 포함</span>
            </div>
            <ul className="hbar-list" aria-label="하위 논점별 글 수">
              {agg.questions.map((q) => (
                <li key={q.qId} className="hbar-row">
                  <span className="hbar-label">
                    <strong title={qText(ds, q.qId)}>{q.qId}</strong>
                  </span>
                  <div className="hbar-pair">
                    <div className="hbar-track"><div className="hbar-fill" style={{ width: `${(q.primaryPosts / scale) * 100}%`, background: "var(--series-1)" }} /></div>
                    <div className="hbar-track"><div className="hbar-fill" style={{ width: `${(q.anyPosts / scale) * 100}%`, background: "var(--seq-2)" }} /></div>
                  </div>
                  <span className="hbar-value">
                    {q.anyPosts === 0 ? (
                      <span className="map-zero">확인된 글 0건 (현재 배정 기준)</span>
                    ) : (
                      <>
                        주 {q.primaryPosts}개 · {q.primaryAuthors}명
                        <br />
                        부 포함 {q.anyPosts}개 · {q.anyAuthors}명
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <p className="small" style={{ marginTop: "0.75rem" }}>
              {(["new", "off", "hold"] as const).map((t, i) => (
                <span key={t}>
                  {i > 0 ? " · " : ""}
                  <Link href={`/forum/${ds.forum.id}/posts/#filter=${t}`}>{SPECIAL_TARGET_LABEL[t]}{t === "new" ? "(교수 확인 전 포함)" : ""}</Link>{" "}
                  {agg.special[t].posts === 0 ? "현재 배정에서 0건" : `${agg.special[t].posts}개`}
                </span>
              ))}
            </p>
          </>
        ) : null}
      </section>

      {profile ? (
        <section className="card" aria-labelledby="dmap-comment">
          <h2 className="card-title" id="dmap-comment">
            첨언 초안
            <InfoTip label="첨언 초안">
              <span>
                관찰 → 해석 → 대안 → 보류 → 질문의 정해진 형식입니다. 숫자는 코드가 계산한 사실(회색 칩)로만 나옵니다. 학생을 진단하지 않고, 글 수만으로 수업 시간을 옮기자고 하지 않습니다. 교수만 보는 초안이며, 쓰기 전에 원문을 확인하세요.
              </span>
            </InfoTip>
          </h2>
          <div className="btn-row">
            <button type="button" className="btn btn-primary" onClick={() => void cRun.run(cInput, cBasis)} disabled={cRun.busy || !ready}>
              {comment ? "첨언 다시 만들기" : "첨언 초안 만들기"}
            </button>
            <span className="small muted">{cRun.modelLabel}</span>
            {comment ? <ToolLabel provider={comment.provider} model={comment.responseModel} /> : null}
          </div>
          <AiRunStatus busy={cRun.busy} wait={cRun.wait} error={cRun.error} retryable={cRun.retryable} idleMessage={null} onRetry={() => void cRun.run(cInput, cBasis)} />
          {d.latestComment && !comment ? <CaveatNote>배정이 바뀌어 사실 목록이 달라졌습니다. 이전 첨언은 쓰지 않습니다. 다시 만드세요.</CaveatNote> : null}
          {lastFailedComment ? <CaveatNote>마지막 첨언 실행({formatDateTime(lastFailedComment.createdAt)})은 형식 오류라 쓰지 않았습니다. {lastFailedComment.result.problems.slice(0, 2).join(" ")}</CaveatNote> : null}
          {comment ? (
            <>
              <p className="small muted" style={{ margin: "0.5rem 0" }}>
                회색 칩만 코드가 계산한 사실입니다. 칩 밖의 문장은 모두 <GuessMark provider={comment.provider} />입니다.
              </p>
              {comment.result.status === "needs-review" ? <CaveatNote>검토 필요: {comment.result.problems.join(" ")}</CaveatNote> : null}
              {comment.result.items.map((it, k) => (
                <div key={k} className="cm-item">
                  <dl>
                    {COMMENT_FIELDS.map((f) => (
                      <div key={f} style={{ display: "contents" }}>
                        <dt>{COMMENT_FIELD_LABEL[f]}</dt>
                        <dd>
                          <FactText text={it.fields[f]} facts={facts} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {it.issues.length > 0 ? (
                    <div className="cm-actions">
                      <span className="badge badge-danger">검토 필요</span>
                    </div>
                  ) : null}
                </div>
              ))}
              <div className="btn-row" style={{ marginTop: "0.75rem" }}>
                <button type="button" className="btn btn-sm btn-outline" onClick={() => void copyComment()}>
                  표지와 함께 복사
                </button>
                <span role="status" className="small muted">{copied}</span>
              </div>
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
