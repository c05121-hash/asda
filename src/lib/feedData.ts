import "server-only";
import { builtinCharacters, handleOf, type Character } from "./characters";
import { mergeComments, type PostComment } from "./postComments";
import { cachedPostComments, ensurePostComments } from "./postCommentsAi";
import type { PlayerState } from "./player";
import { allCharactersFor } from "./sim";
import { getFeed } from "./social";

/** 화면에 보내는 게시물 한 개 (캐릭터 게시물과 내 게시물 공통) */
export type FeedItem = {
  /** "캐릭터ID/게시물ID" 또는 "me/게시물ID" */
  key: string;
  authorId: string;
  author: string;
  handle: string;
  avatar: string | null;
  image: string;
  caption: string;
  /** 정렬용 시각 (ms) */
  at: number;
  likes: number;
  liked: boolean;
  saved: boolean;
  comments: number;
  /** 최근 댓글 두 개 (피드 카드 미리보기) */
  preview: { handle: string; text: string }[];
  /** 작성자의 직업 (게시물 머리줄 둘째 줄) */
  sub?: string;
};

function hash(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** 캐릭터 게시물의 좋아요 수: 다른 사람들 반응(고정값) + 내 좋아요 */
function baseLikes(c: Character, key: string) {
  const base = c.creatorId === "system" ? 120 : 15;
  return base + (hash(key) % (base * 3));
}

// 피드 날짜(YYYY-MM-DD)는 그날 오후 어느 때쯤으로 본다
function dateToMs(date: string, key: string) {
  const t = Date.parse(`${date}T12:00:00+09:00`);
  return (Number.isFinite(t) ? t : Date.now()) + (hash(key) % (8 * 3600_000));
}

/** 댓글 단 사람의 화면 이름 */
function nameOf(by: string, s: PlayerState, extra: Character[] = []): string {
  if (by === "me") return s.profile?.nickname ?? "나";
  const c = extra.find((x) => x.id === by) ?? builtinCharacters.find((x) => x.id === by);
  return c ? handleOf(c) : "알 수 없음";
}

/**
 * 캐릭터 게시물의 전체 댓글: 맞팔 친구들이 사진을 보고 단 댓글(캐시) + 내가 단 댓글과 받은 답글.
 * 아직 만들지 않았으면 백그라운드로 만들기 시작하고 지금은 저장된 것만 돌려준다.
 */
export async function commentsOfCharacterPost(c: Character, key: string, at: number, s: PlayerState, post?: { image: string; caption: string }): Promise<PostComment[]> {
  const cached = await cachedPostComments(key);
  if (!cached && post) ensurePostComments(c, { id: key.split("/")[1], ...post }, at);
  return mergeComments(cached ?? [], s.comments[key] ?? [], Date.now());
}

const previewOf = (list: PostComment[], s: PlayerState, extra: Character[]) => list.slice(-2).map((x) => ({ handle: nameOf(x.by, s, extra), text: x.text }));

export async function postsOf(c: Character, s: PlayerState): Promise<FeedItem[]> {
  const feed = await getFeed(c);
  return Promise.all(feed.posts.map(async (p) => {
    const key = `${c.id}/${p.id}`;
    const liked = s.postLikes.includes(key);
    const comments = await commentsOfCharacterPost(c, key, dateToMs(p.date, key), s, { image: p.image, caption: p.caption });
    return {
      key,
      authorId: c.id,
      author: c.name,
      handle: handleOf(c),
      avatar: c.imageUrl,
      image: p.image,
      caption: p.caption,
      at: dateToMs(p.date, key),
      likes: baseLikes(c, key) + (liked ? 1 : 0),
      liked,
      saved: s.saved.includes(key),
      comments: comments.length,
      preview: previewOf(comments, s, [c]),
      sub: c.job,
    };
  }));
}

export function myPosts(s: PlayerState, people: Character[] = []): FeedItem[] {
  const nick = s.profile?.nickname ?? "나";
  return s.posts.map((p) => {
    const key = `me/${p.id}`;
    return {
      key,
      authorId: "me",
      author: nick,
      handle: nick,
      avatar: s.avatarUrl,
      image: p.imageUrl,
      caption: p.caption,
      at: p.at,
      likes: p.likes,
      liked: false,
      saved: false,
      comments: s.comments[key]?.length ?? 0,
      preview: previewOf(s.comments[key] ?? [], s, people),
    };
  });
}

/** 홈 피드: 내가 팔로우하는 사람들 + 내 게시물. 비어 있으면 추천 게시물 */
export async function homeFeed(playerId: string, s: PlayerState) {
  const chars = await allCharactersFor(playerId);
  const following = chars.filter((c) => ["mutual", "requested"].includes(s.follows[c.id]?.status ?? ""));
  const items = [...myPosts(s, chars)];
  for (const c of following) items.push(...(await postsOf(c, s)));
  items.sort((a, b) => b.at - a.at);
  const suggested: FeedItem[] = [];
  if (items.length < 6) {
    for (const c of chars.filter((c) => !following.includes(c) && c.creatorId === "system")) suggested.push(...(await postsOf(c, s)).slice(0, 2));
    suggested.sort((a, b) => hash(a.key) - hash(b.key));
  }
  return { items, suggested };
}

/** 탐색 탭: 모든 공개 게시물 (섞어서) */
export async function exploreFeed(playerId: string, s: PlayerState) {
  const chars = await allCharactersFor(playerId);
  const items: FeedItem[] = [];
  for (const c of chars) items.push(...(await postsOf(c, s)));
  return items.sort((a, b) => hash(a.key + "x") - hash(b.key + "x"));
}

export async function findPost(playerId: string, s: PlayerState, key: string) {
  const [authorId, postId] = key.split("/");
  if (authorId === "me") return myPosts(s, await allCharactersFor(playerId)).find((p) => p.key === key) ?? null;
  const c = (await allCharactersFor(playerId)).find((x) => x.id === authorId);
  if (!c) return null;
  return (await postsOf(c, s)).find((p) => p.key === `${authorId}/${postId}`) ?? null;
}
