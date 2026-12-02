import { TopBar } from "@/components/AppShell";
import Settings from "@/components/Settings";

export const metadata = { title: "설정 · 다락" };

export default function SettingsPage() {
  return (
    <>
      <TopBar title="설정" back="/me" />
      <main className="mx-auto w-full max-w-xl pb-16">
        <Settings />
      </main>
    </>
  );
}
