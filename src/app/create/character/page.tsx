import { TopBar } from "@/components/AppShell";
import CharacterForm from "@/components/CharacterForm";

export const metadata = { title: "캐릭터 만들기 · 다락" };

export default function CreateCharacterPage() {
  return (
    <>
      <TopBar title="캐릭터 만들기" back="/create" />
      <main className="mx-auto w-full max-w-2xl px-4 pt-6 pb-16 md:px-8">
        <CharacterForm />
      </main>
    </>
  );
}
