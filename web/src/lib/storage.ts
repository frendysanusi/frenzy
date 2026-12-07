import { useState } from "react";

const read = <T,>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem("frenzy:" + key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
};

const write = (key: string, value: unknown) => {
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

/** The room code from the invite link, else the last one used, else a new one. */
export function roomCode() {
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ";
  const fresh = () => Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  const fromLink = new URLSearchParams(location.search).get("room");
  const code = (fromLink || read("room", "") || fresh()).toUpperCase().slice(0, 6);
  write("room", code);
  return code;
}
