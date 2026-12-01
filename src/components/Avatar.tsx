// 이미지 업로드(Supabase Storage)가 붙기 전까지 이름 첫 글자로 만드는 아바타
const TONES = ["#4b3f6b", "#3f5a6b", "#6b4b3f", "#3f6b55", "#6b3f5c", "#5c5a3a"];

export default function Avatar({ name, id, size = 56 }: { name: string; id: string; size?: number }) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full font-serif text-paper"
      style={{ width: size, height: size, background: TONES[h % TONES.length], fontSize: size * 0.42 }}
    >
      {name.slice(0, 1)}
    </span>
  );
}
