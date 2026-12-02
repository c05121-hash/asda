import { Suspense } from "react";
import { TopBar } from "@/components/AppShell";
import NewPost from "@/components/NewPost";

export const metadata = { title: "새 게시물 · 다락" };

async function Form({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  return <NewPost initialKind={kind === "story" ? "story" : "post"} />;
}

export default function NewPostPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  return (
    <>
      <TopBar title="새 게시물" back="/create" />
      <main className="mx-auto w-full max-w-xl pb-16">
        <Suspense fallback={null}>
          <Form searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
