import { TopBar } from "@/components/AppShell";
import MeEdit from "@/components/MeEdit";

export const metadata = { title: "프로필 편집 · 다락" };

export default function MeEditPage() {
  return (
    <>
      <TopBar title="프로필 편집" back="/me" />
      <main className="mx-auto w-full max-w-xl px-4 pt-6 pb-16">
        <MeEdit />
      </main>
    </>
  );
}
