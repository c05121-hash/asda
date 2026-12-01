"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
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
  const refresh = useCallback(async () => {
    const res = await fetch("/api/me", { cache: "no-store" });
    if (res.ok) {
      const p = (await res.json()) as PlayerView;
      setDayOffset(p.dayOffset ?? 0);
      setPlayer(p);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 첫 로드 때 서버 상태를 가져온다
    refresh();
    // 화면을 켜 둔 동안 30초마다: 새 DM·알림 배지가 저절로 뜨게
    const t = setInterval(() => {
      if (document.visibilityState === "visible") refresh().catch(() => {});
    }, 30_000);
    return () => clearInterval(t);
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

