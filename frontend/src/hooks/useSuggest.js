import { useEffect, useMemo, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import newRequest from "../utils/newRequest";
import { slugify } from "../constants/catalog";
import { t } from "../i18n";

const EMPTY = { trades: [], wilaya: null, services: [], products: [] };

/** Live suggestions for a search box, asked once typing pauses. */
export default function useSuggest(text) {
  const q = text.trim();
  const [settled, setSettled] = useState(q);
  useEffect(() => {
    const id = setTimeout(() => setSettled(q), 160);
    return () => clearTimeout(id);
  }, [q]);
  const { data = EMPTY, isFetching } = useQuery({
    queryKey: ["suggest", settled.toLowerCase()],
    queryFn: async ({ signal }) => (await newRequest.get("/meta/suggest", { params: { q: settled }, signal })).data,
    enabled: settled.length > 1,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  // one flat list, in the order the arrow keys walk through it
  const items = useMemo(() => {
    if (q.length < 2) return [];
    const at = data.wilaya ? `/${slugify(data.wilaya)}` : "";
    return [
      ...data.trades.map((x) => ({
        id: `t-${x.slug}`, kind: "trade", category: x.category, label: t(x.name),
        hint: data.wilaya ? t(data.wilaya) : x.subCategory ? t(x.category) : t("All services"), to: `/services/${x.slug}${at}`,
      })),
      ...data.services.map((x) => ({ id: `s-${x._id}`, kind: "service", category: x.category, label: x.title, hint: [t(x.subCategory || x.category), x.location && t(x.location)].filter(Boolean).join(" · "), to: `/service/${x._id}` })),
      ...data.products.map((x) => ({ id: `p-${x._id}`, kind: "product", label: x.title, hint: t(x.category), to: `/product/${x._id}` })),
    ];
  }, [data, q]);
  return { items, isFetching };
}
