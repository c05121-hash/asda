import ProfileForm from "@/components/ProfileForm";

export const metadata = { title: "시작하기 · 다락" };

export default function WelcomePage() {
  return (
    <main className="mx-auto w-full max-w-xl px-5 pt-12 pb-16 sm:px-8 md:pt-20">
      <p className="font-serif text-lg text-lamp-ink">다락</p>
      <h1 className="mt-5 font-serif text-3xl leading-snug sm:text-4xl">
        이 도시에서 지낼
        <br />
        나를 소개해 주세요
      </h1>
      <p className="mt-4 mb-10 text-mist">
        적은 내용에 따라 매일 마주치는 사람과 상황이 달라져요. 만 19세 이상만 이용할 수 있어요. 지금은 로그인 없이 이 접속 환경(IP)에 저장돼요.
      </p>
      <ProfileForm submitLabel="이 도시에서 시작하기" next="/today" />
    </main>
  );
}
