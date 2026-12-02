import { Suspense } from "react";
import Inbox from "./inbox-data";

// PC에서는 왼쪽에 대화 목록, 오른쪽에 대화를 나란히 둔다
export default function DmLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <aside aria-label="대화 목록" className="sticky top-0 hidden h-dvh w-[340px] shrink-0 overflow-y-auto border-r border-line md:block lg:w-[397px]">
        <Suspense fallback={<p className="px-6 py-16 text-center text-mist">불러오는 중…</p>}>
          <Inbox />
        </Suspense>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
