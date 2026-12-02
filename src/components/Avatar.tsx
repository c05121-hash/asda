// 프로필 이미지가 없으면 이름 첫 글자로 만드는 아바타
const TONES = ["#4b3f6b", "#3f5a6b", "#6b4b3f", "#3f6b55", "#6b3f5c", "#5c5a3a"];

type Props = { name: string; id: string; imageUrl?: string | null; size?: number; className?: string };

export default function Avatar({ name, id, imageUrl, size = 56, className = "" }: Props) {
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- 생성 이미지는 이미 512px WebP로 최적화됨
      <img
        src={imageUrl}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        className={`shrink-0 rounded-full object-cover ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-semibold text-white ${className}`}
      style={{ width: size, height: size, background: TONES[h % TONES.length], fontSize: size * 0.42 }}
    >
      {name.slice(0, 1)}
    </span>
  );
}
