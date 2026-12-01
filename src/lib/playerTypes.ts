// 화면과 서버가 같이 쓰는 플레이어 데이터 타입
export type MyPost = { id: string; imageUrl: string; caption: string; at: number; likes: number; likedBy: string[]; comments: { charId: string; text: string }[] };
export type MyStory = { id: string; imageUrl: string; caption: string; at: number; views: number; likedBy: string[] };
export type Notice = { id: string; kind: "like" | "follow" | "dm" | "comment" | "caught" | "breakup" | "money" | "job" | "info"; text: string; charId?: string; at: number; read: boolean };
export type Job = { title: string; company: string; tier: number; salary: number };
export type Investment = { id: string; name: string; kind: string; principal: number; value: number; risk: number };
export type Booking = { id: string; kind: "travel" | "stay"; title: string; place: string; date: string; price: number };

