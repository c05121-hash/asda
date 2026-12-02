// 앱 전체에서 쓰는 선 아이콘 (24×24, 직접 그린 단순한 도형)
type P = { className?: string; filled?: boolean; title?: string };

function Svg({ className = "size-6", children, title, filled }: P & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} ${filled ? "fill-current" : "fill-none"} stroke-current`}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

export const HomeIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 10.5 12 3.5l8.5 7V20a.5.5 0 0 1-.5.5h-5v-6h-6v6H4a.5.5 0 0 1-.5-.5z" />
  </Svg>
);
export const SearchIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m15.5 15.5 5 5" />
  </Svg>
);
export const CompassIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <circle cx="12" cy="12" r="9" />
    <path d="m15.5 8.5-2 5-5 2 2-5z" />
  </Svg>
);
export const PlusSquareIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
    <path d="M12 8v8M8 12h8" />
  </Svg>
);
/** 오늘의 이벤트: 달력 위 작은 별 */
export const TodayIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
    <path d="M3.5 9.5h17M8 3v4M16 3v4" />
    <path d="m12 12 .9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 14.1l2-.3z" />
  </Svg>
);
export const HeartIcon = (p: P) => (
  <Svg {...p}>
    <path d="M12 20s-7.5-4.4-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.6 12 20 12 20Z" />
  </Svg>
);
export const ChatIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <path d="M20.5 12a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.1-4.2A8.5 8.5 0 1 1 20.5 12Z" />
  </Svg>
);
export const SendIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <path d="M21 3.5 3 10.5l7 2.6 2.6 7L21 3.5Z" />
    <path d="m10 13.1 5.5-5.4" />
  </Svg>
);
export const BookmarkIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 3.5h12v17l-6-4.5-6 4.5z" />
  </Svg>
);
export const GridIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" />
    <path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17" />
  </Svg>
);
export const PeopleIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <circle cx="9" cy="8.5" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
  </Svg>
);
export const ChevronLeftIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <path d="M15 4.5 7.5 12l7.5 7.5" />
  </Svg>
);
export const MoreIcon = (p: P) => (
  <Svg {...p} filled>
    <circle cx="5.5" cy="12" r="1.3" />
    <circle cx="12" cy="12" r="1.3" />
    <circle cx="18.5" cy="12" r="1.3" />
  </Svg>
);
export const MenuIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <path d="M3.5 6.5h17M3.5 12h17M3.5 17.5h17" />
  </Svg>
);
export const LockIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <rect x="5" y="10.5" width="14" height="10" rx="2" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </Svg>
);
export const EditIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3Z" />
    <path d="m14.5 7.5 3 3" />
  </Svg>
);
export const CameraIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <path d="M4 7.5h3l1.5-2.5h7L17 7.5h3a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13" r="3.8" />
  </Svg>
);
export const CloseIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />
  </Svg>
);
export const ChartIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </Svg>
);
export const WalletIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <path d="M4 6.5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1z" />
    <path d="M4 6.5 15 3.5v3M20 12h-4a1.5 1.5 0 0 0 0 3h4" />
  </Svg>
);
/** 설정: 톱니바퀴 */
export const GearIcon = (p: P) => (
  <Svg {...p} filled={false}>
    <path d="M19.13 10.03 L21.41 10.09 L21.41 13.91 L19.13 13.97 L18.44 15.65 L20.00 17.30 L17.30 20.00 L15.65 18.44 L13.97 19.13 L13.91 21.41 L10.09 21.41 L10.03 19.13 L8.35 18.44 L6.70 20.00 L4.00 17.30 L5.56 15.65 L4.87 13.97 L2.59 13.91 L2.59 10.09 L4.87 10.03 L5.56 8.35 L4.00 6.70 L6.70 4.00 L8.35 5.56 L10.03 4.87 L10.09 2.59 L13.91 2.59 L13.97 4.87 L15.65 5.56 L17.30 4.00 L20.00 6.70 L18.44 8.35Z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);
