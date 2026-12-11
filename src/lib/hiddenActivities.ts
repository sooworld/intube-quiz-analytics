/**
 * 퀴즈 화면에서 숨긴 기능 (docs/decisions.md U23, 2026-11-27). 퀴즈의 목적(부족·헷갈림 관찰 → 다시 가르칠 개념·
 * 보충할 학생·고칠 문항 결정)에 직접 쓰이지 않는 탐색 기능이다. 코드는 그대로 두고 화면에서만 뺀다(렌더링하지 않는다).
 * 되살리려면 목록에서 지운다. 클라이언트 컴포넌트도 쓰므로 데이터 파일을 import하지 않는다.
 */
export type QuizFeature = "cowrong-tab" | "network-tab" | "group-cluster" | "group-density" | "analysis-summary" | "tag-fit";

export const HIDDEN_QUIZ_FEATURES: readonly QuizFeature[] = ["cowrong-tab", "network-tab", "group-cluster", "group-density", "analysis-summary", "tag-fit"];

export function isHiddenFeature(feature: QuizFeature): boolean {
  return HIDDEN_QUIZ_FEATURES.includes(feature);
}

/** AI 작업을 쓰는 퀴즈 기능. 쓰는 곳이 모두 숨겨지면 AI 설정의 작업별 모델 표에서도 뺀다 */
const AI_TASK_USERS: Record<string, QuizFeature[]> = {
  "analysis-summary": ["analysis-summary"],
};

export function isHiddenAiTask(task: string): boolean {
  const features = AI_TASK_USERS[task];
  return !!features && features.every(isHiddenFeature);
}
