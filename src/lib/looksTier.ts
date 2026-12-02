// 얼굴 분석 외모 점수(0~100)를 게임 안 단계로 나눈다. 사진 생성의 외모 단계(30·60·90)와 같은 기준.
export type LooksBand = "low" | "mid" | "high";

export function looksTier(score: number, gender?: string): { band: LooksBand; label: string; desc: string } {
  const pretty = gender === "남성" ? "잘생김" : "예쁨";
  if (score >= 75) return { band: "high", label: pretty, desc: "첫눈에 눈에 띄는 얼굴이에요. 외모를 보는 상대에게 특히 유리해요." };
  // 65~74: 표시만 '중상타치' (게임 판정 단계는 mid 그대로)
  if (score >= 65) return { band: "mid", label: "중상타치", desc: "평균보다 확실히 나은 얼굴이에요. 꾸미면 눈에 띄고, 다른 수준까지 맞으면 잘 통해요." };
  if (score >= 45) return { band: "mid", label: "평타", desc: "호감 가는 평균 이상 얼굴이에요. 다른 수준까지 맞으면 충분히 통해요." };
  return { band: "low", label: "평범", desc: "외모보다 재력·학력·직업과 대화로 승부하는 편이 좋아요." };
}
