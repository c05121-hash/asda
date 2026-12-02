import "server-only";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { headers } from "next/headers";
import type { FaceAnalysis } from "./compat";
import { emitPlayer } from "./live";

// 로그인 전 임시 신원: 접속 IP를 해시한 값. (같은 와이파이를 쓰는 사람은 같은 플레이어로 묶이고,
// 모바일 데이터처럼 IP가 바뀌면 다른 플레이어가 된다.) 로그인이 붙으면 Supabase 사용자 ID로 바꾼다.
export async function getPlayerId(): Promise<string> {
  const h = await headers();
  // 외부 공개(Cloudflare 터널)일 때는 cf-connecting-ip가 실제 접속자 IP다
  const ip = h.get("cf-connecting-ip") || h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  const salt = process.env.PLAYER_ID_SALT || "darak-dev";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 20);
}

export type PlayerProfile = {
  nickname: string;
  age: number;
  gender: "남성" | "여성" | "기타" | "밝히지 않음";
  job: string;
  hobbies: string;
  personality: string;
  appearance: string;
  intro: string;
  /** 재력·학력·직업 단계 (compat.ts의 *_LEVELS 라벨) */
  wealth?: string;
  education?: string;
  career?: string;
  /** 관심 있는 성별 */
  interestedIn?: "남성" | "여성" | "모두";
  /** 고른 직업·직급 (careers.ts) */
  jobId?: string;
  jobRank?: string;
  /** 고른 대학과 재학 상태 */
  university?: string;
  uniStatus?: string;
  /** 생년월일 (나이는 이걸로 계산한다) */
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

/**
 * met: 만난 적 있음 / requested: 내가 팔로우 요청 / mutual: 맞팔
 * follower: 상대가 나를 팔로우(나는 아직) / request_in: 상대가 먼저 DM(선디엠)을 보냄
 */
export type FollowStatus = "met" | "requested" | "mutual" | "follower" | "request_in";

import type { DatePlan } from "./gifts";
import type { Booking, Investment, Job, MyPost, MyStory, Notice } from "./playerTypes";
export type { Booking, Investment, Job, MyPost, MyStory, Notice };

export type Encounter = {
  activity: string;
  title: string;
  scene: string;
  choices: { text: string; fit: "good" | "neutral" | "bad" }[];
  outcomes: { good: string; neutral: string; bad: string };
  /** 기존 히로인이 등장하면 그 ID, 새 히로인이면 null */
  characterId: string | null;
  /** 새 히로인일 때 어떤 사람인지 한 줄 */
  heroineHint?: string;
};

export type DayRecord = {
  encounter: Encounter;
  chosen?: number;
  result?: "good" | "neutral" | "bad";
  /** 새 히로인 만들기를 마쳤는지 */
  heroineId?: string;
  /** 실제로 확정된 결과 문장 (원래 결과문 + 맞팔 거절 등). 화면은 이것을 보여 준다 */
  outcomeText?: string;
};

export type PlayerState = {
  profile: PlayerProfile | null;
  follows: Record<string, { status: FollowStatus; since: number; /** 요청 상태일 때 실제로 만난 적 있는지 (없으면 만난 것으로 본다) */ met?: boolean; /** 이벤트에서 맞팔을 거절당함 (궁합이 나아지기 전까지는 수동 팔로우도 요청으로 남는다) */ refused?: boolean }>;
  affinity: Record<string, number>;
  /** 캐릭터와 처음 만난 이벤트 요약. 대화 프롬프트에 들어간다 */
  memories: Record<string, string>;
  /** YYYY-MM-DD(한국 시간) → 그날의 이벤트 */
  days: Record<string, DayRecord>;
  /** 좋아요를 누른 스토리 ID */
  likes: string[];
  avatarUrl: string | null;
  face: FaceAnalysis | null;
  isPublic: boolean;
  posts: MyPost[];
  stories: MyStory[];
  /** 캐릭터가 아닌 사람들(군중) 팔로워 수 */
  crowdFollowers: number;
  notifications: Notice[];
  /** 서버가 대신 받아 둔 DM (선디엠, 스토리 답장 등). DM 창을 열면 옮겨 간다 */
  inbox: Record<string, InboxItem[]>;
  /** DM 사진 작업 (캐릭터 ID → 상태). 답장 글은 먼저 보내고 사진은 따로 찍어서 다 되면 받은 편지함에 넣는다 */
  /** 헤어진 기록 (다시 사귀면 지운다). 캐릭터가 왜 헤어졌는지 알고 냉담하게 반응하게 */
  breakups?: Record<string, { at: number; by: "player" | "character"; reason: string }>;
  /** 계정에 저장한 19세 이상 확인 (브라우저 확인과 함께) */
  adultOk?: boolean;
  /** 말 높이 단계 (0 존댓말 ~ 3 편한 반말). 가장 가까웠던 단계를 기억한다 */
  speechStage?: Record<string, number>;
  /** 기분 상함 (호감도가 연달아 깎이면 쌓이고, 좋은 대화·시간이 지나면 풀린다) */
  irritation?: Record<string, { level: number; at: number }>;
  /** 오늘 오른 호감도 (사람마다 하루 상한) */
  affinityToday?: Record<string, { date: string; gained: number }>;
  photoJobs?: Record<string, { state: "queued" | "generating" | "validating"; kind: string; at: number }>;
  /** 연인 */
  partners: string[];
  /** 평판 0~100 */
  reputation: number;
  /** 연인이 있는데 다른 사람과 플러팅한 횟수 */
  flirts: Record<string, number>;
  /** 게임 머니 (만 원). null이면 아직 프로필 재력으로 정하지 않음 */
  money: number | null;
  job: Job | null;
  investments: Investment[];
  bookings: Booking[];
  donated: number;
  /** 마지막으로 대화한 시각 / 안 읽어서 캐릭터가 다시 연락한 시각 */
  lastChat: Record<string, number>;
  lastPing: Record<string, number>;
  /** 내가 좋아요 누른 게시물 ("캐릭터ID/게시물ID") */
  postLikes: string[];
  /** 저장한 게시물 */
  saved: string[];
  /** 게시물 댓글 (내 댓글과 캐릭터 답글) */
  comments: Record<string, { id: string; by: string; text: string; at: number }[]>;
  /** 하루 정산을 마친 날짜 */
  settledOn?: string;
  /** 생일 축하 DM을 받은 해 (한 해에 한 번) */
  birthdayYear?: number;
  /** 시간을 두고 천천히 들어올 반응 (좋아요·팔로우·DM) */
  pending?: Pending[];
  /** 방금 한 선물·데이트 신청 (다음 답장에 반영하고 지운다) */
  actions?: Record<string, { kind: "gift" | "date"; text: string; at: number }>;
  /** 데이트 약속 */
  dates?: DatePlan[];
  /** 산 물건 (자동차·집·시계·가방·옷 등). 자산에 들어간다 */
  owned?: Owned[];
  /** 사진 만들기 화면 사용량 (하루 한도) */
  studio?: { date: string; count: number };
  /** 내가 보낸 DM에 상대가 언제 읽고 언제 답할지 (서버가 정한다. 답하면 지운다) */
  replyPlans?: Record<string, ReplyPlan>;
};

/** 서버가 대신 받아 둔 DM. 사진 요청이나 읽씹 표시가 같이 올 수 있다 */
export type InboxItem = {
  text: string;
  at: number;
  /** 내 메시지에 대한 답장(과 그 사진)인지. 아니면 상대가 먼저 보낸 메시지 (선디엠·이별 통보 등) */
  reply?: boolean;
  /** 답장과 함께 온 사진 (서버가 이미 찍어 둔 것) */
  image?: string;
  /** (예전 방식) 답장과 함께 보낼 사진 요청 */
  photo?: { kind: string; scene: string; story: boolean };
  /** 읽고 답하지 않음 (글 없이 읽음 표시만) */
  ignored?: boolean;
  /** 내 스토리에 단 답장이면 그 스토리 사진 (DM에 인용해 보여 준다) */
  storyImage?: string;
};

export type DmTurn = { role: "user" | "model"; content: string; image?: string; imageNote?: string };

export type Owned = { id: string; goods: "car" | "house" | "watch" | "bag" | "fashion" | "electronics" | "etc"; title: string; provider: string; price: number; at: number; bragged?: boolean };

export type ReplyPlan = {
  /** 답장을 만드는 중인 시각 (두 곳에서 동시에 만들지 않게) */
  claimedAt?: number;
  /** 계획을 세운 시각 (내가 첫 메시지를 보낸 때) */
  at: number;
  /** 읽음 표시가 뜨는 시각 (상대가 폰을 확인하는 때: 지금 하는 일에 따라 다르다) */
  readAt: number;
  /** 답장이 오는 시각 = 읽은 뒤 안 읽은 메시지 수만큼 읽고 쓰는 시간 */
  replyAt: number;
  /** 왜 늦는지 (화면에 보여 주지 않고, 기록용) */
  reason: string;
  /** 답장을 만들 때 쓸 대화 (브라우저가 보낸 최근 대화). 내가 보내면 늘어난다 */
  history?: DmTurn[];
  /** 스토리 답장이면 그 스토리 내용 */
  story?: string;
  /** 대화가 바뀔 때마다 1씩 (답장을 만드는 동안 새로 보낸 메시지가 있는지 알려고) */
  rev?: number;
  /** 답장 만들기 실패 횟수 */
  tries?: number;
};

export type Pending = {
  at: number;
  kind: "like" | "crowdLikes" | "crowdFollow" | "follow" | "dm" | "reply" | "admirer" | "hello" | "comment" | "crowdComment" | "commentReply";
  charId?: string;
  item?: { kind: "post" | "story" | "avatar"; id?: string };
  n?: number;
  text?: string;
  /** 댓글: 어느 게시물 ("캐릭터ID/게시물ID" 또는 "me/게시물ID") */
  key?: string;
  /** 댓글 단 사람 (crowd:핸들) */
  by?: string;
};

const EMPTY: PlayerState = {
  profile: null,
  follows: {},
  affinity: {},
  memories: {},
  days: {},
  likes: [],
  avatarUrl: null,
  face: null,
  isPublic: true,
  posts: [],
  stories: [],
  crowdFollowers: 0,
  notifications: [],
  inbox: {},
  partners: [],
  reputation: 70,
  flirts: {},
  money: null,
  job: null,
  investments: [],
  bookings: [],
  donated: 0,
  lastChat: {},
  lastPing: {},
  postLikes: [],
  saved: [],
  comments: {},
};
const DIR = path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "players");
const file = (id: string) => path.join(DIR, `${id}.json`);

export async function loadPlayer(id: string): Promise<PlayerState> {
  // 파일이 정말 없을 때만 새 플레이어. 있는데 못 읽으면(다른 쓰기와 겹침 등) 다시 읽고, 끝내 안 되면 오류를 낸다
  // (빈 상태를 돌려주면 updatePlayer가 그걸 저장해서 플레이 기록이 통째로 사라진다)
  for (let i = 0; ; i++) {
    try {
      return { ...EMPTY, ...JSON.parse(await readFile(file(id), "utf8")) };
    } catch (err) {
      const missing = (err as NodeJS.ErrnoException).code === "ENOENT";
      if (missing && i >= 2) return structuredClone(EMPTY);
      if (i >= 5) {
        // 손상된 파일: 원본은 따로 남기고 마지막 정상 백업으로 복구
        try {
          const bak = JSON.parse(await readFile(`${file(id)}.bak`, "utf8"));
          await copyFile(file(id), `${file(id)}.corrupt-${Date.now()}`).catch(() => {});
          console.error(`[player] ${id} 파일이 손상돼 백업에서 복구했어요`, err);
          return { ...EMPTY, ...bak };
        } catch {
          throw new Error(`플레이어 파일을 읽지 못했어요: ${id}`);
        }
      }
      await new Promise((r) => setTimeout(r, 100 * (i + 1)));
    }
  }
}

// 잠금은 globalThis에 둔다 (라우트마다 모듈이 따로 올라와도 같은 플레이어는 한 줄로 처리)
const locks = ((globalThis as unknown as { __darakPlayerLocks?: Map<string, Promise<unknown>> }).__darakPlayerLocks ??= new Map());
const backedUp = new Map<string, number>();

/** 한 플레이어의 상태를 읽고-고치고-쓰기를 순서대로 처리한다 */
export async function updatePlayer<T>(id: string, fn: (s: PlayerState) => T | Promise<T>): Promise<T> {
  const prev = locks.get(id) ?? Promise.resolve();
  const job = prev.then(async () => {
    const s = await loadPlayer(id);
    const out = await fn(s);
    await mkdir(DIR, { recursive: true });
    // 10분에 한 번 정상 파일을 백업으로 남긴다
    if (Date.now() - (backedUp.get(id) ?? 0) > 10 * 60_000) {
      backedUp.set(id, Date.now());
      await copyFile(file(id), `${file(id)}.bak`).catch(() => {});
    }
    const tmp = `${file(id)}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(s));
    await rename(tmp, file(id));
    // 실시간: 열린 화면에 바로 알린다
    emitPlayer(id);
    return out;
  });
  locks.set(id, job.catch(() => {}));
  return job;
}

export function clampAffinity(n: number) {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function describeProfile(p: PlayerProfile | null): string {
  if (!p) return "";
  return [
    `닉네임: ${p.nickname}`,
    `나이: ${p.age}세`,
    p.birthMonth && p.birthDay && `생일: ${p.birthMonth}월 ${p.birthDay}일`,
    `성별: ${p.gender}`,
    p.heightCm && `키: ${p.heightCm}cm`,
    p.bodyType && `체형: ${p.bodyType}`,
    p.mbti && p.mbti !== "모름" && `MBTI: ${p.mbti}`,
    p.region && `사는 곳: ${p.region}`,
    p.job && `직업: ${p.job}`,
    p.hobbies && `취미: ${p.hobbies}`,
    p.personality && `성격: ${p.personality}`,
    p.appearance && `외모: ${p.appearance}`,
    p.intro && `자기소개: ${p.intro}`,
    p.university ? `학교: ${p.university}${p.uniStatus ? ` ${p.uniStatus}` : ""}` : p.education && `학력: ${p.education}`,
    p.wealth && `재산: ${p.wealth}`,
    p.career && `직업 수준: ${p.career}`,
    p.drinking && `술: ${p.drinking}`,
    p.smoking && `담배: ${p.smoking}`,
  ]
    .filter(Boolean)
    .join("\n");
}
