import { notFound } from "next/navigation";
import { Suspense } from "react";
import CharacterForm from "@/components/CharacterForm";
import { getPlayerId } from "@/lib/player";
import { findCharacter } from "@/lib/store";

async function Edit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getPlayerId();
  const c = await findCharacter(id, viewer);
  if (!c || !viewer || c.creatorId !== viewer) notFound();
  const initial = {
    id: c.id,
    name: c.name,
    tagline: c.tagline,
    description: c.description,
    personality: c.personality,
    speechStyle: c.speechStyle,
    scenario: c.scenario,
    greeting: c.greeting,
    exampleDialogues: c.exampleDialogues,
    tags: c.tags,
    visibility: c.visibility,
    isAdult: c.isAdult,
    imageUrl: c.imageUrl,
    imageStyle: c.imageStyle,
    age: c.age,
    job: c.job,
    hobbies: c.hobbies,
  };
  return <CharacterForm initial={initial} />;
}

export default function EditPage({ params }: PageProps<"/characters/[id]/edit">) {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-10 pb-16 sm:px-8 md:pt-16">
      <h1 className="mb-10 font-serif text-3xl">캐릭터 수정</h1>
      <Suspense fallback={<p className="text-mist">불러오는 중…</p>}>
        <Edit params={params} />
      </Suspense>
    </main>
  );
}
