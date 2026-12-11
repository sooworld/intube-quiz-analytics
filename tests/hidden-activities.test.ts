// 퀴즈 화면에서 숨긴 기능 (docs/decisions.md U23). 서술형 퀴즈는 숨김이 아니라 삭제했다(U25).
import { describe, expect, it } from "vitest";
import { getCourses } from "@/lib/data";
import { isHiddenAiTask, isHiddenFeature } from "@/lib/hiddenActivities";

describe("숨긴 기능", () => {
  it("쓰는 화면이 모두 숨겨진 AI 작업만 설정 표에서 뺀다", () => {
    // 결과 요약: 퀴즈 요약 카드(U23)가 숨겨졌다
    expect(isHiddenAiTask("analysis-summary")).toBe(true);
    expect(isHiddenAiTask("tag-draft")).toBe(false);
    expect(isHiddenAiTask("forum-comment")).toBe(false);
  });

  it("퀴즈의 탐색 기능 여섯 개를 숨긴다(U23)", () => {
    for (const f of ["cowrong-tab", "network-tab", "group-cluster", "group-density", "analysis-summary", "tag-fit"] as const) expect(isHiddenFeature(f)).toBe(true);
  });
});

describe("서술형 퀴즈 삭제 (U25)", () => {
  it("강좌 활동 목록에 서술형 퀴즈가 없고 다른 활동은 그대로다", () => {
    const activities = getCourses().flatMap((c) => c.sections.flatMap((s) => s.activities));
    expect(activities.some((a) => a.id === "quiz-w5e")).toBe(false);
    expect(activities.find((a) => a.id === "quiz-w5")!.href).toBe("/quiz/quiz-w5/");
    expect(activities.find((a) => a.id === "f5")!.href).toBeDefined();
  });
});
