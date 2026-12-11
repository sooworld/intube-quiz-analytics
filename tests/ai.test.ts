// AI 제공자 계약 테스트 (docs/decisions.md §8). 실제 네트워크는 쓰지 않고 fetch를 주입한다.
// 제공자 계약은 작업과 무관하므로 태그 초안 작업(tag-draft)으로 확인한다.
import { describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { blockReason, providerLabel, providerModelLabel, providerShortLabel } from "@/lib/ai/capabilities";
import { createRequestGate, runTask } from "@/lib/ai/client";
import { fromAnthropicError } from "@/lib/ai/providers/anthropic";
import { readChatCompletion } from "@/lib/ai/providers/openai";
import { tagDraftInput, tagDraftTask } from "@/lib/ai/tasks/tagDraft";
import { charCount, findQuoteSpan } from "@/lib/ai/text";
import { AiError, type ProviderConfig } from "@/lib/ai/types";
import { getDataset } from "@/lib/data";

const ds = getDataset("quiz-w5")!;
const INPUT = tagDraftInput(ds.quiz.concepts, ds.quiz.items);
const RAW = tagDraftTask.mock(INPUT);
const KEY = "sk-test-SECRET-1234567890";
const TEXT = "중첩 루프라 O(n²)이다. 해시 집합으로 한 번만 순회하면 된다.\n 단점은 추가 메모리가 필요하다는 것이다.";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
const geminiOk = (raw: unknown = RAW) => jsonResponse({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(raw) }] } }] });
const run = (config: ProviderConfig, opts: Omit<Parameters<typeof runTask>[2], "config"> = {}) => runTask(tagDraftTask, INPUT, { config, ...opts });

describe("글자 수·인용 위치", () => {
  it("글자 수는 NFC 기준이라 분해형 한글도 한 글자로 센다", () => {
    expect(charCount("가".normalize("NFD"))).toBe(1);
    expect(charCount("A😀B")).toBe(3);
  });

  it("인용 위치는 공백 차이를 무시하고 원문 기준으로 찾는다", () => {
    const span = findQuoteSpan(TEXT, "순회하면 된다. 단점은");
    expect(span).not.toBeNull();
    expect(TEXT.slice(span![0], span![1])).toBe("순회하면 된다.\n 단점은");
    expect(findQuoteSpan(TEXT, "“중첩 루프라 O(n²)이다.”")).toEqual([0, 15]);
    expect(findQuoteSpan(TEXT, "")).toBeNull();
  });
});

describe("제공자 계약 (runTask)", () => {
  const gemini: ProviderConfig = { provider: "gemini", model: "gemini-test", apiKey: KEY };

  it("키가 없으면 실행 전에 막는다", async () => {
    const fetchImpl = vi.fn();
    await expect(run({ ...gemini, apiKey: "" }, { fetchImpl })).rejects.toMatchObject({ kind: "missing-key" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("Gemini: 키는 헤더로만, URL에는 없다. JSON 스키마 출력을 요청한다", async () => {
    const fetchImpl = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => geminiOk());
    const r = await run(gemini, { fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
    expect(url).not.toContain(KEY);
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
    const body = JSON.parse(init!.body as string);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema).toBeDefined();
    expect(JSON.stringify(body)).not.toContain(KEY);
    expect(r.result.status).not.toBe("invalid");
    expect(r.provider).toBe("gemini");
    expect(JSON.stringify(r)).not.toContain(KEY);
  });

  it.each([
    [400, { error: { message: "API key not valid", details: [{ reason: "API_KEY_INVALID" }] } }, "auth"],
    [403, { error: { message: "forbidden" } }, "auth"],
    [404, { error: { message: "model not found" } }, "not-found"],
    [400, { error: { message: "bad schema" } }, "bad-request"],
    [429, { error: { message: "quota" } }, "rate-limit"],
    [503, { error: { message: "busy" } }, "server"],
  ])("Gemini HTTP %i → %s", async (status, body, kind) => {
    const fetchImpl = vi.fn(async () => jsonResponse(body, status));
    await expect(run(gemini, { fetchImpl })).rejects.toMatchObject({ kind });
  });

  it("오류 메시지에 키가 나오지 않는다", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: { message: `bad key ${KEY}` } }, 401));
    const err = await run(gemini, { fetchImpl }).catch((e: AiError) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).message).not.toContain(KEY);
  });

  it.each([
    [{ promptFeedback: { blockReason: "SAFETY" } }, "safety"],
    [{ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] }, "safety"],
    [{ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "{" }] } }] }, "truncated"],
  ])("Gemini 응답 종료 사유 분류 %#", async (body, kind) => {
    const fetchImpl = vi.fn(async () => jsonResponse(body));
    await expect(run(gemini, { fetchImpl })).rejects.toMatchObject({ kind });
  });

  it("네트워크 실패(CORS 포함) → network", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(run(gemini, { fetchImpl })).rejects.toMatchObject({ kind: "network" });
  });

  it("형식 오류는 한 번만 다시 시도한다", async () => {
    const bad = jsonResponse({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "not json" }] } }] });
    const fetchImpl = vi.fn().mockResolvedValueOnce(bad).mockResolvedValueOnce(geminiOk());
    const r = await run(gemini, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(r.calls).toBe(2);
    expect(r.result.status).not.toBe("invalid");

    const always = vi.fn(async () => jsonResponse({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "" }] } }] }));
    await expect(run(gemini, { fetchImpl: always })).rejects.toMatchObject({ kind: "format" });
    expect(always).toHaveBeenCalledTimes(2);
  });

  it("취소하면 aborted, 시간이 지나면 timeout", async () => {
    const hang = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))),
    );
    const ctrl = new AbortController();
    const p = run(gemini, { fetchImpl: hang, signal: ctrl.signal });
    ctrl.abort();
    await expect(p).rejects.toMatchObject({ kind: "aborted" });
    await expect(run(gemini, { fetchImpl: hang, timeoutMs: 10 })).rejects.toMatchObject({ kind: "timeout" });
  });

  it("OpenAI 호환: Bearer 헤더, json_schema strict, 거절·잘림 처리", async () => {
    const cfg: ProviderConfig = { provider: "openai", model: "m", apiKey: KEY, baseUrl: "https://example.test/v1/" };
    const fetchImpl = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => jsonResponse({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(RAW) } }] }));
    await run(cfg, { fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://example.test/v1/chat/completions");
    expect((init!.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(init!.body as string);
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.max_tokens).toBe(tagDraftTask.maxTokens);

    const refusal = vi.fn(async () => jsonResponse({ choices: [{ finish_reason: "stop", message: { content: null, refusal: "no" } }] }));
    await expect(run(cfg, { fetchImpl: refusal })).rejects.toMatchObject({ kind: "refusal" });
    const length = vi.fn(async () => jsonResponse({ choices: [{ finish_reason: "length", message: { content: "{" } }] }));
    await expect(run(cfg, { fetchImpl: length })).rejects.toMatchObject({ kind: "truncated" });
  });

  it("Anthropic: SDK가 키·브라우저 허용 헤더·구조화 출력·거절 대체를 보낸다", async () => {
    const cfg: ProviderConfig = { provider: "anthropic", model: "claude-opus-5-5", apiKey: KEY };
    const msg = (stop: string, text: string) => ({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-opus-5-5",
      content: [{ type: "text", text }],
      stop_reason: stop,
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    });
    const fetchImpl = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => jsonResponse(msg("end_turn", JSON.stringify(RAW))));
    const r = await run(cfg, { fetchImpl });
    expect(r.result.status).not.toBe("invalid");
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toContain("/v1/messages");
    const headers = init!.headers as Headers; // SDK는 자체 Headers 객체를 넘긴다
    expect(headers.get("authorization")).toBe(`Bearer ${KEY}`); // SDK 1.x는 Bearer로 보낸다
    expect(headers.get("anthropic-dangerous-direct-browser-access")).toBe("true");
    expect(headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    const body = JSON.parse(init!.body as string);
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.fallbacks).toBe("default");

    const refusal = vi.fn(async () => jsonResponse(msg("refusal", "")));
    await expect(run(cfg, { fetchImpl: refusal })).rejects.toMatchObject({ kind: "refusal" });
    const cut = vi.fn(async () => jsonResponse(msg("max_tokens", "{")));
    await expect(run(cfg, { fetchImpl: cut })).rejects.toMatchObject({ kind: "truncated" });
    const authFail = vi.fn(async () => jsonResponse({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, 401));
    await expect(run(cfg, { fetchImpl: authFail })).rejects.toMatchObject({ kind: "auth" });
  });

  it("거절 대체를 받지 않는 모델에는 fallbacks를 보내지 않는다", async () => {
    const fetchImpl = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      jsonResponse({ id: "m", type: "message", role: "assistant", model: "x", content: [{ type: "text", text: JSON.stringify(RAW) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }),
    );
    await run({ provider: "anthropic", model: "claude-haiku-5-5", apiKey: KEY }, { fetchImpl });
    const body = JSON.parse(fetchImpl.mock.calls[0]![1]!.body as string);
    expect(body.fallbacks).toBeUndefined();
  });

  it("키에 따옴표·특수문자가 있어도 SDK 오류 메시지에서 가려진다", () => {
    const key = 'sk-fake-"secret%/x';
    const err = new Anthropic.AuthenticationError(401, { error: { message: "Invalid " + key } }, undefined, new Headers());
    const out = fromAnthropicError(err, key);
    expect(out.kind).toBe("auth");
    expect(out.message).not.toContain("secret");
  });

  it("요청 문지기: 새 요청이나 대상 전환 뒤에는 이전 응답이 무효다", () => {
    const g = createRequestGate();
    const a = g.next();
    expect(g.isCurrent(a)).toBe(true);
    const b = g.next();
    expect(g.isCurrent(a)).toBe(false);
    g.invalidate();
    expect(g.isCurrent(b)).toBe(false);
  });
});

describe("실행 전 차단 (능력표)", () => {
  it("연결 확인(모델 목록)도 같은 규칙을 거친다: http 외부 주소 차단, 모델 id는 없어도 된다", () => {
    const base: ProviderConfig = { provider: "openai", model: "", apiKey: KEY, baseUrl: "http://untrusted.example/v1" };
    expect(blockReason(base, "http:", "list-models")?.kind).toBe("unsupported");
    expect(blockReason({ ...base, baseUrl: "https://api.example/v1" }, "https:", "list-models")).toBeNull();
    expect(blockReason({ ...base, apiKey: "" }, "https:", "list-models")?.kind).toBe("missing-key");
  });

  it("https 페이지에서 http 엔드포인트, localhost가 아닌 http, 모델 없음은 막는다", () => {
    const base: ProviderConfig = { provider: "openai", model: "m", apiKey: KEY };
    expect(blockReason({ ...base, baseUrl: "http://localhost:11434/v1" }, "https:")?.kind).toBe("unsupported");
    expect(blockReason({ ...base, baseUrl: "http://localhost:11434/v1" }, "http:")).toBeNull();
    expect(blockReason({ ...base, baseUrl: "http://example.com/v1" }, "http:")).not.toBeNull();
    expect(blockReason({ ...base, model: " " })).not.toBeNull();
    expect(blockReason({ provider: "mock", model: "" })).toBeNull();
  });
});

describe("표시 이름", () => {
  it("'제공자 · 모델'로 보이고, 지금 목록에 없는 제공자(2026-11-11에 뺀 lg 등)는 기록의 id 그대로 보인다", () => {
    expect(providerShortLabel("gemini")).toBe("Google");
    expect(providerModelLabel("gemini", "gemini-x")).toBe("Google Gemini · gemini-x");
    expect(providerModelLabel("gemini", "gemini-x", true)).toBe("Google · gemini-x");
    expect(providerLabel("lg")).toBe("lg");
    expect(providerModelLabel("lg", "k-exaone_v2.5", true)).toBe("lg · k-exaone_v2.5");
  });
});

describe("OpenAI 호환 응답 해석", () => {
  it("사용량: completion_tokens_details의 추론 토큰을 읽고, 사용량이 없으면 null", () => {
    const r = readChatCompletion({ model: "m", choices: [{ finish_reason: "stop", message: { content: "{}" } }], usage: { completion_tokens: 5, completion_tokens_details: { reasoning_tokens: 2 } } });
    expect(r.usage).toEqual({ completionTokens: 5, reasoningTokens: 2 });
    expect(readChatCompletion({ choices: [{ finish_reason: "stop", message: { content: "{}" } }] }).usage).toBeNull();
  });
});
