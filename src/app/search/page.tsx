import Portal from "@/components/Portal";

export const metadata = { title: "누리 검색 · 다락" };

// 게임 속 검색 포털: 여행·숙박 예약, 기부, 취직, 투자. 모두 가상의 업체와 게임 머니.
export default function SearchPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-10 pb-16 sm:px-8 md:pt-16">
      <h1 className="font-serif text-3xl">누리 검색</h1>
      <p className="mt-2 mb-6 text-mist">게임 속 포털이에요. 결과는 모두 가상의 업체이고, 돈은 게임 머니로만 오가요.</p>
      <Portal />
    </main>
  );
}
