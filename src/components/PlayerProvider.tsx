"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { FaceAnalysis, Stats } from "@/lib/compat";
import type { Booking, Investment, Job, MyPost, MyStory, Notice } from "@/lib/playerTypes";
import { setDayOffset } from "@/lib/events";
import type { DatePlan } from "@/lib/gifts";

export type FollowStatus = "met" | "requested" | "mutual" | "follower" | "request_in";
export type Profile = {
  jobId?: string;
  jobRank?: string;
  university?: string;
  uniStatus?: string;
  nickname: string;
  age: number;
  gender: "남성" | "여성" | "기타" | "밝히지 않음";
  job: string;
  hobbies: string;
  personality: string;
  appearance: string;
  intro: string;
  wealth: string;
  education: string;
  career: string;
  interestedIn: "남성" | "여성" | "모두";
  birthYear?: number;
  birthMonth?: number;
  birthDay?: number;
  heightCm?: number;
  bodyType?: string;
  mbti?: string;
  region?: string;
  drinking?: string;
  smoking?: string;
};
export type DayView = {
  encounter: { activity: string; title: string; scene: string; choices: { text: string }[]; characterId: string | null; heroineHint?: string };
  chosen?: number;
  result?: "good" | "neutral" | "bad";
  outcome?: string;
  heroineId?: string;
};
export type PlayerView = {
  dayOffset?: number;
  dates?: DatePlan[];
  /** 계정에 저장한 19세 이상 확인 */
  adultOk?: boolean;
  profile: Profile | null;
  follows: Record<string, { status: FollowStatus; since: number }>;
  affinity: Record<string, number>;
  days: Record<string, DayView>;
  avatarUrl: string | null;
  face: FaceAnalysis | null;
  isPublic: boolean;
  posts: MyPost[];
  stories: MyStory[];
  crowdFollowers: number;
  notifications: Notice[];
  inboxCount: Record<string, number>;
  /** DM 사진 작업 (서버가 찍는 중) */
  photoJobs?: Record<string, { state: "queued" | "generating" | "validating"; kind: string; at: number }>;
  partners: string[];
  reputation: number;
  money: number | null;
  job: Job | null;
  investments: Investment[];
  bookings: Booking[];
  donated: number;
  stats: Stats;
  level: number;
};

type Ctx = { player: PlayerView | null; refresh: () => Promise<void> };
const PlayerContext = createContext<Ctx>({ player: null, refresh: async () => {} });

export function usePlayer() {
  return useContext(PlayerContext);
}

// 플레이어 상태는 서버(접속 IP 기준)에 있다. 화면은 /api/me로 받아 쓴다.
export default function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [player, setPlayer] = useState<PlayerView | null>(null);
  const router = useRouter();
  const stamp = useRef<string | null>(null);
  const refresh = useCallback(async () => {
    const res = await fetch("/api/me", { cache: "no-store" });
    if (res.ok) {
      const p = (await res.json()) as PlayerView;
      setDayOffset(p.dayOffset ?? 0);
      setPlayer(p);
      // 무언가 바뀌었으면(알림·DM·돈·팔로우·좋아요·스토리) 서버에서 그리는 화면(피드·DM 목록·게시물)도 새로 그린다
      const next = JSON.stringify([
        p.notifications?.length,
        p.notifications?.[0]?.id,
        p.inboxCount,
        p.money,
        p.follows,
        p.posts?.map((x) => x.likes),
        p.stories?.length,
      ]);
      if (stamp.current !== null && stamp.current !== next) router.refresh();
      stamp.current = next;
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 첫 로드 때 서버 상태를 가져온다
    refresh();
    // 실시간: 서버가 내 상태를 저장하는 순간 SSE로 신호가 오고, 그때 바로 새로 받는다 (DM 화면 등에도 알린다)
    let pending: ReturnType<typeof setTimeout> | null = null;
    const es = new EventSource("/api/live");
    es.addEventListener("change", () => {
      window.dispatchEvent(new Event("darak:live"));
      if (pending) return;
      pending = setTimeout(() => {
        pending = null;
        refresh().catch(() => {});
      }, 80);
    });
    // 연결이 끊긴 동안을 대비한 느린 확인 (30초)
    const t = setInterval(() => {
      if (document.visibilityState === "visible") refresh().catch(() => {});
    }, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      es.close();
      if (pending) clearTimeout(pending);
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return <PlayerContext.Provider value={{ player, refresh }}>{children}</PlayerContext.Provider>;
}

/** 처음 온 사람은 프로필부터 (usePathname 때문에 Suspense 안에서 쓴다) */
export function OnboardingGuard() {
  const { player } = usePlayer();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (player && !player.profile && pathname !== "/welcome") router.replace("/welcome");
  }, [player, pathname, router]);
  return null;
}

