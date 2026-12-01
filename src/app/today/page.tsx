import TodayEvent from "@/components/TodayEvent";
import { builtinCharacters } from "@/lib/characters";

export const metadata = { title: "오늘의 이벤트 · 다락" };

export default function TodayPage() {
  const people = Object.fromEntries(builtinCharacters.map((c) => [c.id, { name: c.name, imageUrl: c.imageUrl }]));
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-10 pb-16 sm:px-8 md:pt-16">
      <TodayEvent people={people} devReset={process.env.NODE_ENV !== "production" || process.env.ALLOW_EVENT_RESET === "true"} />
    </main>
  );
}
