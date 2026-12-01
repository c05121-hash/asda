import { TopBar } from "@/components/AppShell";
import CharacterForm from "@/components/CharacterForm";

export const metadata = { title: "캐릭터 만들기 · 다락" };

export default function CreateCharacterPage() {
  return (
    <>
      <TopBar title="캐릭터 만들기" back="/create" />
      <main className="mx-auto w-full max-w-2xl px-4 pt-6 pb-16 md:px-8">
        <p className="mb-8 text-sm text-mist">채운 내용이 그대로 캐릭터의 기억과 말투가 돼요. 별표 항목만 채워도 시작할 수 있어요.</p>
        <CharacterForm />
      </main>
    </>
  );
}
