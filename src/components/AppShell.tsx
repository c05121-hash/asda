"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import PlayerProvider, { OnboardingGuard } from "./PlayerProvider";

const NAV = [
  { href: "/", label: "탐색", icon: "M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" },
  { href: "/today", label: "오늘", icon: "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm-1 5h16M8 3v5m8-5v5" },
  { href: "/dm", label: "DM", icon: "M21 4 3 11l7 2.5L12.5 21 21 4Zm-11 9.5L21 4" },
  { href: "/me", label: "내 정보", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0" },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/" || pathname.startsWith("/characters");
  if (href === "/me") return pathname.startsWith("/me") || pathname.startsWith("/create");
  return pathname.startsWith(href);
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

function SideNav() {
  const pathname = usePathname();
  return (
    <ul className="mt-10 space-y-1">
      {NAV.map((n) => {
        const active = isActive(pathname, n.href);
        return (
          <li key={n.href}>
            <Link
              href={n.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 ${
                active ? "bg-ink-raised text-paper" : "text-mist hover:text-paper"
              }`}
            >
              <Icon d={n.icon} />
              {n.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// 모바일 하단 탭. 대화 화면에서는 입력창을 위해 숨긴다.
function BottomNav() {
  const pathname = usePathname();
  if (pathname.startsWith("/dm/") || pathname === "/welcome") return null;
  return (
    <>
      <div aria-hidden className="h-20 md:hidden" />
      <nav aria-label="주 메뉴" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-ink/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="grid grid-cols-4">
          {NAV.map((n) => {
            const active = isActive(pathname, n.href);
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center gap-1 py-2.5 text-[11px] ${active ? "text-lamp" : "text-mist"}`}
                >
                  <Icon d={n.icon} />
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <PlayerProvider>
    <Suspense fallback={null}>
      <OnboardingGuard />
    </Suspense>
    <div className="flex min-h-dvh">
      {/* PC: 왼쪽 사이드바 */}
      <nav aria-label="주 메뉴" className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-line px-4 py-8 md:flex">
        <Link href="/" className="px-3 font-serif text-2xl text-lamp">
          다락
        </Link>
        <Suspense fallback={null}>
          <SideNav />
        </Suspense>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        {children}
        <Suspense fallback={null}>
          <BottomNav />
        </Suspense>
      </div>
    </div>
    </PlayerProvider>
  );
}
