import { useState } from "react";

export const read = <T,>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem("frenzy:" + key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
};

export const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem("frenzy:" + key, JSON.stringify(value));
  } catch {}
};

/** State that is saved in this browser under `frenzy:<key>`. */
export function useStored<T>(key: string, fallback: T) {
  const [value, setValue] = useState(() => read(key, fallback));
  const set = (next: T) => {
    setValue(next);
    write(key, next);
  };
  return [value, set] as const;
}

const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const freshCode = () =>
  Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");

/** The room code from the invite link, else the last one used, else a new one. */
export function roomCode() {
  const fromLink = new URLSearchParams(location.search).get("room");
  const code = (fromLink || read("room", "") || freshCode()).toUpperCase().slice(0, 6);
  write("room", code);
  return code;
}
