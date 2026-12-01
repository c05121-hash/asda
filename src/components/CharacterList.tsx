import Link from "next/link";
import type { CharacterSummary } from "@/lib/characters";
import Avatar from "./Avatar";
import FollowBadge from "./FollowBadge";

export default function CharacterList({ items, empty }: { items: CharacterSummary[]; empty?: React.ReactNode }) {
  if (items.length === 0) return <>{empty}</>;
  return (
    <ul className="grid gap-x-8 lg:grid-cols-2">
      {items.map((c) => (
        <li key={c.id} className="border-b border-line">
          <Link href={`/characters/${c.id}`} className="group flex gap-4 py-5">
            <Avatar name={c.name} id={c.id} imageUrl={c.imageUrl} size={64} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="truncate font-serif text-xl group-hover:text-lamp-ink">{c.name}</h3>
                {c.isAdult && <span className="rounded border border-paper/60 px-1.5 text-[11px] text-lamp-ink">19</span>}
                {c.visibility === "private" && <span className="text-xs text-mist">비공개</span>}
                <FollowBadge id={c.id} />
              </div>
              <p className="mt-0.5 text-sm text-mist">{[c.age && `${c.age}세`, c.job].filter(Boolean).join(" · ")}</p>
              <p className="mt-1 line-clamp-2 text-sm text-paper/85">{c.tagline}</p>
              {c.hint && <p className="mt-2 text-xs text-mist">{c.hint}</p>}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
