import { TopBar } from "@/components/AppShell";
import MeEdit from "@/components/MeEdit";

export const metadata = { title: "프로필 편집 · 다락" };

export default function MeEditPage() {
  return (
    <>
      <TopBar title="프로필 편집" back="/me" />
      <main className="mx-auto w-full max-w-xl px-4 pt-6 pb-16">
        <MeEdit />
        <p className="mt-8 text-xs text-mist">로그인이 생기기 전까지는 이 접속 환경(IP)에 저장돼요.</p>
      </main>
    </>
  );
}
