import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TopBar } from "@/components/AppShell";
import CharacterForm from "@/components/CharacterForm";
import DevPhotoPanel from "@/components/look/DevPhotoPanel";
import IdentityPanel from "@/components/look/IdentityPanel";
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
  return (
    <>
      <CharacterForm initial={initial} />
      <section className="mt-12 border-t border-line pt-8">
        <h2 className="text-lg font-semibold">기준 이미지와 사진 미리보기</h2>
        <p className="mt-1 mb-5 text-sm text-mist">정면·45도·옆·상반신·전신 기준 이미지가 있어야 모든 사진이 같은 얼굴로 나와요.</p>
        <IdentityPanel characterId={c.id} />
      </section>
      <DevPhotoPanel characterId={c.id} />
    </>
  );
}

export default function EditPage({ params }: PageProps<"/characters/[id]/edit">) {
  return (
    <>
      <TopBar title="캐릭터 수정" back="/me" />
      <main className="mx-auto w-full max-w-2xl px-4 pt-6 pb-16 md:px-8">
        <Suspense fallback={<p className="text-mist">불러오는 중…</p>}>
          <Edit params={params} />
        </Suspense>
      </main>
    </>
  );
}
