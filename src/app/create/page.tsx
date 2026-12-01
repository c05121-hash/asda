import Link from "next/link";
import { TopBar } from "@/components/AppShell";
import { CameraIcon, PeopleIcon, PlusSquareIcon } from "@/components/icons";

export const metadata = { title: "만들기 · 다락" };

const ITEMS = [
  { href: "/create/post", icon: PlusSquareIcon, title: "게시물", desc: "피드에 사진을 올려요. 공개 계정이면 모르는 사람도 반응해요." },
  { href: "/create/post?kind=story", icon: CameraIcon, title: "스토리", desc: "24시간 동안만 보여요. 맞팔한 사람이 답장할 수 있어요." },
  { href: "/create/character", icon: PeopleIcon, title: "캐릭터", desc: "성격과 말투를 정해 새로운 사람을 만들어요." },
];

export default function CreatePage() {
  return (
    <>
      <TopBar title="만들기" back="/" />
      <main className="mx-auto w-full max-w-xl px-4 pt-4 pb-16">
        <ul className="divide-y divide-line">
          {ITEMS.map(({ href, icon: I, title, desc }) => (
            <li key={href}>
              <Link href={href} className="flex items-center gap-4 py-4">
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-ink-raised">
                  <I className="size-6" />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-sm text-mist">{desc}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
