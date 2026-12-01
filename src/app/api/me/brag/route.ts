import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { saveAvatar } from "@/lib/avatar";
import { normalizeImage } from "@/lib/face";
import { generateImage } from "@/lib/imageQueue";
import { getPlayerId, loadPlayer, updatePlayer, type Owned } from "@/lib/player";
import { runWave } from "@/lib/sim";

const schema = z.object({ ownedId: z.string().min(1).max(16), caption: z.string().trim().max(300).optional() });

// 산 물건 자랑글: 그 물건을 찍은 폰 사진(사람 없이)을 만들어 내 피드에 올린다. 맞팔 친구들이 좋아요·댓글로 반응한다.
const SCENE: Record<Owned["goods"], (o: Owned) => string> = {
  car: (o) => `the brand-new car "${o.title}" just delivered, parked in a clean underground apartment parking garage, three-quarter front view, glossy paint reflecting the ceiling lights, the license plate blank or covered with a ribbon`,
  house: (o) => `the newly bought home "${o.title}": a bright living room with a big window and a city view, a few moving boxes and a set of new keys on the kitchen counter`,
  watch: (o) => `the new wristwatch "${o.title}" worn on a wrist (only the hand and wrist visible), the open watch box on a cafe table`,
  bag: (o) => `the new handbag "${o.title}" with its box, tissue paper and shopping bag laid out on a bed`,
  fashion: (o) => `a new clothes haul "${o.title}" neatly laid out on a bed with shopping bags beside it`,
  electronics: (o) => `the new gadget "${o.title}" just unboxed on a desk, the box and wrapping beside it`,
  etc: (o) => `the newly bought "${o.title}" on a table at home`,
};
const CAPTION: Record<Owned["goods"], string[]> = {
  car: ["드디어 뽑았다🚗", "출고 완료... 열심히 산 보람 있다", "내 첫 차 🖤"],
  house: ["내 집 마련 성공🏠", "드디어 이사 왔다... 감격", "이제 진짜 내 집🔑"],
  watch: ["나한테 주는 선물⌚", "고생한 나 칭찬해", "손목 허전했는데 이제 됐다"],
  bag: ["득템🛍️", "참다가 결국 질렀다", "이건 못 참지"],
  fashion: ["오늘 쇼핑 결과 ㅋㅋ", "통장 텅장... 근데 행복", "새 옷 입고 나갈 생각에 설렘"],
  electronics: ["새 장비 들였다", "언박싱 완료", "이걸로 일 잘 될 듯 ㅋㅋ"],
  etc: ["새로 샀다", "득템", "오늘의 소비"],
};

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  const playerId = await getPlayerId();
  const s = await loadPlayer(playerId);
  const o = s.owned?.find((x) => x.id === parsed.data.ownedId);
  if (!o) return Response.json({ error: "산 물건을 찾을 수 없어요." }, { status: 404 });
  if (o.bragged) return Response.json({ error: "이미 자랑글을 올렸어요." }, { status: 409 });
  try {
    const text = `Realistic Instagram feed photo taken with a smartphone by the owner, proudly showing something they just bought: ${SCENE[o.goods](o)}. Natural phone-camera light and perspective, a little casual and imperfect, like a real Korean 20s Instagram post. No faces or people (at most a hand or wrist), no readable text, no brand logos, no license plate numbers, no watermark.`;
    const r = await generateImage([{ text }], "4:5", { tier: "photo" });
    const img = await normalizeImage(r.bytes);
    if (!img) throw new Error("이미지 변환 실패");
    const imageUrl = await saveAvatar(img);
    const id = randomUUID().slice(0, 10);
    const list = CAPTION[o.goods];
    const caption = parsed.data.caption || list[Math.floor(Math.random() * list.length)];
    await updatePlayer(playerId, (st) => {
      st.posts.unshift({ id, imageUrl, caption, at: Date.now(), likes: 0, likedBy: [], comments: [], shows: "none" });
      const own = st.owned?.find((x) => x.id === o.id);
      if (own) own.bragged = true;
    });
    // 맞팔 친구들이 사진을 보고 좋아요·댓글
    after(() => runWave(playerId, "post", id).catch((e) => console.error("반응 시뮬레이션 실패", e)));
    return Response.json({ id, imageUrl, caption }, { status: 201 });
  } catch (err) {
    console.error("자랑글 실패", err instanceof Error ? err.message : err);
    return Response.json({ error: "사진을 만들지 못했어요. 잠시 후 다시 해 주세요." }, { status: 502 });
  }
}
