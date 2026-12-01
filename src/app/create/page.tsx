import CharacterForm from "@/components/CharacterForm";

export const metadata = { title: "캐릭터 만들기 · 다락" };

export default function CreatePage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-10 pb-16 sm:px-8 md:pt-16">
      <h1 className="font-serif text-3xl">캐릭터 만들기</h1>
      <p className="mt-3 mb-10 text-mist">채운 내용이 그대로 캐릭터의 기억과 말투가 돼요. 별표 항목만 채워도 시작할 수 있어요.</p>
      <CharacterForm />
    </main>
  );
}
