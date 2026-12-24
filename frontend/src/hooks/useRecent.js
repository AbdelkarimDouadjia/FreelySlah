import { useEffect, useState } from "react";

const KEY = "recently-viewed";
const MAX = 12;
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(v) ? v.filter((x) => ["gigs", "products"].includes(x?.kind) && /^[a-f0-9]{24}$/i.test(x.id)) : [];
  } catch {
    return [];
  }
};

/** Remembers, in this browser only, that a service or product page was opened. */
export function useRemember(kind, id) {
  useEffect(() => {
    if (!id) return;
    try {
      localStorage.setItem(KEY, JSON.stringify([{ kind, id }, ...read().filter((x) => x.id !== id)].slice(0, MAX)));
    } catch {
      /* private mode */
    }
  }, [kind, id]);
}

/** Ids viewed before, newest first, without the page being read. */
export default function useRecent(kind, except) {
  const [all] = useState(read);
  return all.filter((x) => x.kind === kind && x.id !== except).map((x) => x.id);
}
