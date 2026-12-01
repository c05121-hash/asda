import ProfileForm from "@/components/ProfileForm";

export const metadata = { title: "시작하기 · 다락" };

export default function WelcomePage() {
  return (
    <main className="mx-auto w-full max-w-xl px-4 pt-10 pb-10 md:pt-16">
      <p className="font-logo text-3xl font-bold">다락</p>
      <h1 className="mt-6 text-2xl leading-snug font-bold">
        이 도시에서 지낼
        <br />
        나를 소개해 주세요
      </h1>
      <p className="mt-3 mb-8 text-sm text-mist">
        적은 내용에 따라 만나는 사람과 상황, 상대의 반응이 달라져요. 만 19세 이상만 이용할 수 있어요. 지금은 로그인 없이 이 접속 환경(IP)에 저장돼요.
      </p>
      <ProfileForm submitLabel="이 도시에서 시작하기" next="/today" />
    </main>
  );
}
