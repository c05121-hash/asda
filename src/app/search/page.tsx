import { Suspense } from "react";
import { TopBar } from "@/components/AppShell";
import Portal from "@/components/Portal";

export const metadata = { title: "누리 검색 · 다락" };

async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <Portal initialQuery={(q ?? "").slice(0, 60)} />;
}

// 게임 속 검색 포털: 여행·숙박 예약, 기부, 취직, 투자. 모두 가상의 업체와 게임 머니.
export default function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return (
    <>
      <TopBar title={<span className="font-logo text-xl">누리</span>} back="/explore" />
      <main className="mx-auto w-full max-w-2xl px-4 pt-4 pb-16 md:px-8">
        <p className="mb-4 text-sm text-mist">게임 속 포털이에요. 결과는 모두 가상의 업체이고, 돈은 게임 머니로만 오가요.</p>
        <Suspense fallback={null}>
          <Search searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
