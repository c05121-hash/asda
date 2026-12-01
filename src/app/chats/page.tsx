import ChatList from "@/components/ChatList";

export const metadata = { title: "대화 · 다락" };

export default function ChatsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-10 pb-16 sm:px-8 md:pt-16">
      <h1 className="font-serif text-3xl">대화</h1>
      <p className="mt-3 mb-8 text-mist">나눈 대화는 이 기기에 저장돼요.</p>
      <ChatList />
    </main>
  );
}
