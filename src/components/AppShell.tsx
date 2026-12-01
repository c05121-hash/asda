"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import Avatar from "./Avatar";
import EndDayButton from "./EndDayButton";
import { ChatIcon, CompassIcon, GearIcon, HeartIcon, HomeIcon, PlusSquareIcon, SearchIcon, SendIcon, TodayIcon } from "./icons";
import PlayerProvider, { OnboardingGuard, usePlayer } from "./PlayerProvider";

type Item = { href: string; label: string; icon: (p: { className?: string; filled?: boolean }) => React.ReactNode; match: (p: string) => boolean };

const HOME: Item = { href: "/", label: "홈", icon: HomeIcon, match: (p) => p === "/" };
const EXPLORE: Item = { href: "/explore", label: "탐색", icon: CompassIcon, match: (p) => p.startsWith("/explore") || p.startsWith("/p/") };
const CREATE: Item = { href: "/create", label: "만들기", icon: PlusSquareIcon, match: (p) => p.startsWith("/create") };
const TODAY: Item = { href: "/today", label: "오늘의 이벤트", icon: TodayIcon, match: (p) => p.startsWith("/today") };
const DM: Item = { href: "/dm", label: "메시지", icon: SendIcon, match: (p) => p.startsWith("/dm") };
const ACTIVITY: Item = { href: "/activity", label: "알림", icon: HeartIcon, match: (p) => p.startsWith("/activity") };
const PORTAL: Item = { href: "/search", label: "누리 검색", icon: SearchIcon, match: (p) => p.startsWith("/search") };

/** 새 DM 수와 안 읽은 알림 수 */
export function useBadges() {
  const { player } = usePlayer();
  if (!player) return { dm: 0, activity: 0 };
  const dm = Object.values(player.inboxCount ?? {}).filter((n) => n > 0).length;
  const activity = (player.notifications ?? []).filter((n) => !n.read && n.kind !== "dm").length;
  return { dm, activity };
}

export function Badge({ n, dot }: { n?: number; dot?: boolean }) {
  if (!n) return null;
  if (dot) return <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-ink bg-lamp" aria-label="새 소식" />;
  return (
    <span className="absolute -top-1.5 -right-2 min-w-[18px] rounded-full border-2 border-ink bg-lamp px-1 text-center text-[10px] leading-[14px] font-semibold text-black" aria-label={`새 소식 ${n}개`}>
      {n > 9 ? "9+" : n}
    </span>
  );
}

function MeAvatar({ active, size = 26 }: { active: boolean; size?: number }) {
  const { player } = usePlayer();
  return (
    <span className={`rounded-full ${active ? "ring-2 ring-paper ring-offset-1 ring-offset-ink" : ""}`}>
      <Avatar name={player?.profile?.nickname ?? "나"} id="me" imageUrl={player?.avatarUrl} size={size} />
    </span>
  );
}

function SideNav() {
  const pathname = usePathname();
  const badges = useBadges();
  const items: (Item & { badge?: number })[] = [HOME, EXPLORE, TODAY, { ...DM, badge: badges.dm }, { ...ACTIVITY, badge: badges.activity }, CREATE, PORTAL];
  const meActive = pathname.startsWith("/me");
  return (
    <ul className="mt-8 space-y-1">
      {items.map((n) => {
        const active = n.match(pathname);
        const I = n.icon;
        return (
          <li key={n.href}>
            <Link
              href={n.href}
              aria-label={n.label}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-4 rounded-lg px-3 py-3 hover:bg-ink-raised ${active ? "font-semibold" : ""}`}
            >
              <span className="relative">
                <I className="size-[26px]" filled={active} />
                <Badge n={n.badge} />
              </span>
              <span className="hidden lg:inline">{n.label}</span>
            </Link>
          </li>
        );
      })}
      <li>
        <Link
          href="/me"
          aria-label="프로필"
          aria-current={meActive ? "page" : undefined}
          className={`flex items-center gap-4 rounded-lg px-3 py-3 hover:bg-ink-raised ${meActive ? "font-semibold" : ""}`}
        >
          <MeAvatar active={meActive} />
          <span className="hidden lg:inline">프로필</span>
        </Link>
      </li>
    </ul>
  );
}

// 모바일 하단 탭 (아이콘만). 대화 화면과 첫 프로필 작성 화면에서는 숨긴다.
function BottomNav() {
  const pathname = usePathname();
  if (pathname.startsWith("/dm/") || pathname === "/welcome") return null;
  const items = [HOME, EXPLORE, CREATE, TODAY];
  const meActive = pathname.startsWith("/me");
  return (
    <>
      <div aria-hidden className="h-14 md:hidden" />
      <nav aria-label="주 메뉴" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="grid h-12 grid-cols-5">
          {items.map((n) => {
            const active = n.match(pathname);
            const I = n.icon;
            return (
              <li key={n.href} className="grid">
                <Link href={n.href} aria-label={n.label} aria-current={active ? "page" : undefined} className="grid place-items-center">
                  <I className={`size-[26px] ${active ? "" : "opacity-90"}`} filled={active && n === HOME} />
                </Link>
              </li>
            );
          })}
          <li className="grid">
            <Link href="/me" aria-label="프로필" aria-current={meActive ? "page" : undefined} className="grid place-items-center">
              <MeAvatar active={meActive} />
            </Link>
          </li>
        </ul>
      </nav>
    </>
  );
}

/** 모바일 홈 맨 위 줄: 로고, 알림, 메시지 */
export function HomeTopBar() {
  const badges = useBadges();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between bg-ink px-4 md:hidden">
      <Link href="/" className="font-logo text-[26px] leading-none font-bold tracking-tight">
        다락
      </Link>
      <div className="flex items-center gap-5">
        <EndDayButton />
        <Link href="/activity" aria-label="알림" className="relative">
          <HeartIcon className="size-[26px]" />
          <Badge n={badges.activity} dot />
        </Link>
        <Link href="/dm" aria-label="메시지" className="relative">
          <ChatIcon className="size-[26px]" />
          <Badge n={badges.dm} />
        </Link>
      </div>
    </header>
  );
}

/** 하위 화면 맨 위 줄: 뒤로, 제목, 오른쪽 버튼 */
export function TopBar({ title, back, right }: { title: React.ReactNode; back?: string; right?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-20 grid h-12 grid-cols-[40px_1fr_auto] items-center border-b border-line bg-ink px-2 md:h-14">
      {back ? (
        <Link href={back} aria-label="뒤로" className="grid size-10 place-items-center">
          <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 4.5 7.5 12l7.5 7.5" />
          </svg>
        </Link>
      ) : (
        <span />
      )}
      <h1 className="truncate text-center text-base font-semibold md:text-left">{title}</h1>
      <div className="flex min-w-10 justify-end">{right}</div>
    </header>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <PlayerProvider>
      <Suspense fallback={null}>
        <OnboardingGuard />
      </Suspense>
      <div className="flex min-h-dvh">
        {/* PC: 왼쪽 메뉴 (넓으면 글자까지) */}
        <nav aria-label="주 메뉴" className="sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line px-3 pt-8 pb-5 md:flex md:w-[76px] lg:w-[244px]">
          <Link href="/" className="px-3 font-logo text-2xl font-bold">
            <span className="lg:hidden">다</span>
            <span className="hidden lg:inline">다락</span>
          </Link>
          <Suspense fallback={null}>
            <SideNav />
          </Suspense>
          <Link href="/settings" aria-label="설정" className="mt-auto flex items-center gap-4 rounded-lg px-3 py-3 hover:bg-ink-raised">
            <GearIcon className="size-[26px]" />
            <span className="hidden lg:inline">설정</span>
          </Link>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="fixed top-4 right-6 z-30 hidden md:block">
            <EndDayButton />
          </div>
          {children}
          <Suspense fallback={null}>
            <BottomNav />
          </Suspense>
        </div>
      </div>
    </PlayerProvider>
  );
}
