"use client";

import { usePlayer } from "./PlayerProvider";
import ProfileForm from "./ProfileForm";

export default function MyProfile() {
  const { player } = usePlayer();
  if (!player) return <p className="text-mist">불러오는 중…</p>;
  return <ProfileForm key={player.profile ? "loaded" : "empty"} submitLabel="프로필 저장" />;
}
