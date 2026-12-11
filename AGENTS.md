<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->


## Product Purpose & Scope
모든 기능 설계·수정·리팩터링은 아래 목적에 직접 기여해야 한다.

### 핵심 흐름
1. **강의계획서 기반 퀴즈 생성·연동**: 교수·조교가 강의계획서를 바탕으로 퀴즈(문항 약 8~15개)를 만들고, 각 문항이 강의계획서의 어떤 항목(주차·학습 개념·목표)을 다루는지 연결한다.
2. **학생 응시 → 취약 영역 파악**: 학생들의 퀴즈 결과를 바탕으로 어떤 학생이 어떤 학습 영역에서 취약한지 문항·선택지·xAPI 근거와 함께 파악한다.
3. **보충 그룹 형성**: 비슷한 취약 영역을 가진 학생끼리 보충 그룹을 제안하고, 교수가 검토해 저장하거나 근거가 부족하면 보류한다.

### 현재 범위와 경계
- **1차 초점은 퀴즈 학습활동 1개**: 현재는 단일 퀴즈 활동의 연동·분석·그룹화에 집중하되, 추후 여러 퀴즈를 강좌 단위로 종합해 교수 인사이트를 낼 수 있도록 데이터 구조(강의계획서 단일 원천, xAPI 원천, Q-matrix)를 유지한다.
- **Moodle 연동 전제**: 실제 운영에서는 Moodle과 연결한다. 퀴즈 생성·학생 응시·실제 그룹 반영 등 Moodle 본체와의 연동 경계를 염두에 두고 설계한다.
- **범위 제외 / 후순위**:
  - **서술형 채점(`essay`)**은 목적과 맞지 않아 제거했다(U25). 다시 도입하지 않는다.
  - **토론(`forum`)**은 후순위다. 명시적 요청이 없는 한 토론 기능은 건드리지 않고 퀴즈 목적에 집중한다.

### 기능 판단 기준 (새 기능·변경 전 확인)
- 강의계획서 연동 · 취약 학습 파악 · 보충 그룹 형성 중 **어느 의사결정에 직접 쓰이는가?** 목적과 무관한 탐색 지표나 부가 기능은 넣지 않는다.
- 8~15문항 소규모 학급에서 과장된 해석을 만들지 않는가? ("확률", "진단 확정", "신뢰도", "숙달하지 못함" 표현 금지 — 관찰된 오답 비율·분모·근거 문장으로 표시, 상세 원칙은 `docs/decisions.md` 참조).
- 강의계획서를 단일 원천으로 두고 하드코딩된 개념·목표를 만들지 않는가?


## Code
- Do not preserve backward compatibility in code. Remove obsolete code paths instead of adding compatibility layers, fallbacks, or migrations. This does not apply to raw data, metric definitions, or reported results (see Data).
- Choose the simplest implementation that fully meets the current requirements. Avoid speculative abstractions, configuration, and indirection.
- Keep components modular with clearly separated concerns.
- Prefer established, well-maintained libraries over reimplementation. Use dependencies already in the project before adding new ones. Check documentation and types before concluding a library lacks a capability.
- Match design effort to how hard a decision is to undo. Data schemas, metric definitions, and raw data storage get long-term design, with no stopgaps. Analysis code gets the minimal implementation.