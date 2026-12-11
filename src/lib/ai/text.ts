// AI 작업 검증기가 함께 쓰는 글자 수·원문 인용 도구 (태그 초안·요약·토론).

/** 글자 수: 분해형(NFD) 한글이 두 배로 세지지 않게 NFC로 맞춘 뒤 코드 포인트를 센다 */
export function charCount(text: string): number {
  return [...text.normalize("NFC")].length;
}

/** 모델이 인용 앞뒤에 붙이기 쉬운 따옴표·말줄임표를 걷어 낸다 */
function trimQuote(q: string): string {
  return q.trim().replace(/^["'“”‘’「」『』…\s]+|["'“”‘’「」『』…\s]+$/g, "");
}

/**
 * 공백 차이를 무시하고 원문에서 인용 구간을 찾는다. 원문 기준 [시작, 끝)을 돌려준다.
 * 하이라이트에 원문 위치가 필요하므로 정규화 문자열 → 원문 위치 대응표를 만든다.
 */
export function findQuoteSpan(text: string, quote: string): [number, number] | null {
  const q = trimQuote(quote).replace(/\s+/g, " ");
  if (q === "") return null;
  let norm = "";
  const map: number[] = []; // norm[i]가 원문 어디서 왔는지
  let prevSpace = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (/\s/.test(ch)) {
      if (prevSpace) continue;
      norm += " ";
      map.push(i);
      prevSpace = true;
    } else {
      norm += ch;
      map.push(i);
      prevSpace = false;
    }
  }
  const at = norm.indexOf(q);
  if (at < 0) return null;
  return [map[at]!, map[at + q.length - 1]! + 1];
}
