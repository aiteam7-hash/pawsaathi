// Reports sent from this phone, kept in localStorage (no accounts in the prototype).
const KEY = "pawsaathi:my-reports";
const EVT = "pawsaathi-my-reports";
export type Saved = { code: string; at: string };

export function readMine(raw: string | null): Saved[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x?.code === "string") : [];
  } catch {
    return [];
  }
}

function write(list: Saved[]) {
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20)));
  window.dispatchEvent(new Event(EVT));
}

export function addMine(code: string) {
  const list = readMine(localStorage.getItem(KEY));
  if (list.some((x) => x.code === code)) return;
  write([{ code, at: new Date().toISOString() }, ...list]);
}

export function removeMine(code: string) {
  write(readMine(localStorage.getItem(KEY)).filter((x) => x.code !== code));
}

// For useSyncExternalStore: the snapshot is the raw string, so it is stable between renders.
export const subscribeMine = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
};
export const mineSnapshot = () => localStorage.getItem(KEY);
export const mineServerSnapshot = () => null;
