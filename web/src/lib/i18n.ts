import type { Lang } from "@frenzy/shared";

export type Theme = "system" | "light" | "dark";

export const LANGS: Record<Lang, string> = { id: "Indonesia", en: "English" };

const id = {
  greeting: (n: string) => (n ? `Hai ${n},` : "Hai,"),
  title2: "mau main apa?",
  skip: "Langsung ke daftar game",
  room: "Ruang",
  copy: "Salin tautan",
  copied: "Tersalin",
  copyFail: "Gagal menyalin",
  copyTitle: "Salin tautan undangan",
  size: "Berapa orang?",
  players: (a: number, b: number) => (a === b ? `${a} pemain` : `${a}–${b} pemain`),
  minutes: (m: number) => `~${m} menit`,
  status: { soon: "Segera hadir", ready: "Siap dimainkan" },
  withBots: (n: number) => `+${n} bot`,
  needMax: (n: number) => `Maksimal ${n} pemain`,
  notFor: (n: number) => `Bukan untuk ${n} pemain`,
  vote: "Mau ini",
  voted: "Pilihanmu",
  voteFor: (g: string) => `Pilih ${g}`,
  unvoteFor: (g: string) => `Batalkan pilihan ${g}`,
  start: "Mulai",
  close: "Tutup",
  settings: "Pengaturan akun",
  welcome: "Mau dipanggil siapa?",
  nameLabel: "Nama",
  nameHelp: "Pakai nama yang dikenal teman-temanmu. Disimpan di browser ini.",
  namePh: "Namamu",
  theme: "Tema",
  themes: { system: "Sistem", light: "Terang", dark: "Gelap" } as Record<Theme, string>,
  language: "Bahasa",
  save: "Simpan",
  begin: "Mulai",
  madeBy: "Dibuat oleh frennn",
};

export type Text = typeof id;

const en: Text = {
  greeting: (n) => (n ? `Hi ${n},` : "Hi there,"),
  title2: "what shall we play?",
  skip: "Skip to games",
  room: "Room",
  copy: "Copy link",
  copied: "Copied",
  copyFail: "Copy failed",
  copyTitle: "Copy the invite link",
  size: "How many of you?",
  players: (a, b) => (a === b ? `${a} players` : `${a}–${b} players`),
  minutes: (m) => `~${m} min`,
  status: { soon: "Coming soon", ready: "Ready to play" },
  withBots: (n) => `+${n} ${n === 1 ? "bot" : "bots"}`,
  needMax: (n) => `At most ${n} players`,
  notFor: (n) => `Not for ${n} players`,
  vote: "I want this",
  voted: "Your vote",
  voteFor: (g) => `Vote for ${g}`,
  unvoteFor: (g) => `Remove your vote for ${g}`,
  start: "Start",
  close: "Close",
  settings: "Account settings",
  welcome: "What should we call you?",
  nameLabel: "Name",
  nameHelp: "Use a name your friends will recognise. It is saved in this browser.",
  namePh: "Your name",
  theme: "Theme",
  themes: { system: "System", light: "Light", dark: "Dark" },
  language: "Language",
  save: "Save",
  begin: "Get started",
  madeBy: "Made by frennn",
};

export const TEXT: Record<Lang, Text> = { id, en };
