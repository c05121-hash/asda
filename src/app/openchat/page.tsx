import { TopBar } from "@/components/AppShell";
import OpenChatList from "@/components/OpenChatList";

export const metadata = { title: "오픈채팅 · 다락" };

export default function OpenChatPage() {
  return (
    <>
      <TopBar title="익명 오픈채팅" back="/dm" />
      <main className="mx-auto w-full max-w-xl pb-16">
        <OpenChatList />
      </main>
    </>
  );
}
