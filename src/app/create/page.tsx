import Link from "next/link";
import { TopBar } from "@/components/AppShell";
import { CameraIcon, PeopleIcon, PlusSquareIcon } from "@/components/icons";

export const metadata = { title: "만들기 · 다락" };

const ITEMS = [
  { href: "/create/post", icon: PlusSquareIcon, title: "게시물", desc: "" },
  { href: "/create/post?kind=story", icon: CameraIcon, title: "스토리", desc: "" },
  { href: "/create/character", icon: PeopleIcon, title: "캐릭터", desc: "" },
  { href: "/create/photo", icon: CameraIcon, title: "사진 만들기", desc: "캐릭터 사진을 장면을 정해 직접 찍어요" },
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
                  {desc && <span className="block text-sm text-mist">{desc}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
