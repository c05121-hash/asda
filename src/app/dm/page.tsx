import { Suspense } from "react";
import { SendIcon } from "@/components/icons";
import Inbox from "./inbox-data";

export const metadata = { title: "메시지 · 다락" };

export default function DmPage() {
  return (
    <>
      <main className="pb-10 md:hidden">
        <Suspense fallback={<p className="px-6 py-16 text-center text-mist">불러오는 중…</p>}>
          <Inbox />
        </Suspense>
      </main>
      <div className="hidden h-dvh flex-col items-center justify-center px-6 text-center md:flex">
        <span className="grid size-24 place-items-center rounded-full border-2 border-paper">
          <SendIcon className="size-12" />
        </span>
        <p className="mt-4 text-xl">내 메시지</p>
        <p className="mt-1 text-sm text-mist">맞팔한 사람에게 메시지를 보내 보세요. 답장은 호감도와 상대의 기분에 따라 달라요.</p>
      </div>
    </>
  );
}
