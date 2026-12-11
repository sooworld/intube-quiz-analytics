// 토론 글 텍스트 도구: 문장 나누기, 인용 위치 찾기, 단서 찾기. 순수 함수.

export interface Sentence {
  text: string;
  start: number;
  end: number;
}

/** 문장 단위로 나눈다(원문 위치 포함). 따옴표 안의 마침표에서는 자르지 않는다 */
export function splitSentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  let start = 0;
  let inDouble = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"' || ch === "“" || ch === "”") inDouble = ch === "“" ? true : ch === "”" ? false : !inDouble;
    if (!inDouble && /[.!?。]/.test(ch) && (i + 1 === text.length || /\s/.test(text[i + 1]!))) {
      push(start, i + 1);
      start = i + 1;
    }
  }
  push(start, text.length);
  return out;

  function push(s: number, e: number) {
    while (s < e && /\s/.test(text[s]!)) s++;
    while (e > s && /\s/.test(text[e - 1]!)) e--;
    if (e > s) out.push({ text: text.slice(s, e), start: s, end: e });
  }
}

/** 대조용 정규화: 유니코드 정규화, 따옴표 통일, 공백·줄바꿈·연 구분 기호(/)를 한 칸으로 */
export function normalizeForMatch(s: string): string {
  return s
    .normalize("NFC")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[\s/]+/g, " ")
    .trim();
}

/** needle이 hay의 부분 문자열인지 (정규화 후) */
export function includesNormalized(hay: string, needle: string): boolean {
  const n = normalizeForMatch(needle);
  return n !== "" && normalizeForMatch(hay).includes(n);
}

/** 원문에서 needle의 구간 [start, end). 공백 차이는 허용하지 않고, 정확히 같은 첫 위치만 찾는다 */
export function findSpan(hay: string, needle: string): [number, number] | null {
  const n = needle.trim();
  if (n === "") return null;
  const i = hay.indexOf(n);
  return i < 0 ? null : [i, i + n.length];
}

/** 단서 하나가 글에 있는지 (소문자·정규화 후 부분 문자열) */
export function hasCue(text: string, cue: string): boolean {
  return normalizeForMatch(text).toLowerCase().includes(normalizeForMatch(cue).toLowerCase());
}

/** 글에 들어 있는 단서 목록 */
export function cueHits(text: string, cues: string[]): string[] {
  return cues.filter((c) => hasCue(text, c));
}
