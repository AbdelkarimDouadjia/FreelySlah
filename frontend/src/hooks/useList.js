import { useQuery, keepPreviousData } from "@tanstack/react-query";
import newRequest from "../utils/newRequest";

/** GET a paginated list endpoint. Returns { items, total, pages, ... } using the X-Total-Count header. */
export default function useList(key, url, params = {}, options = {}) {
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== "All")
  );
  const query = useQuery({
    queryKey: [key, clean],
    queryFn: async () => {
      const res = await newRequest.get(url, { params: clean });
      const total = Number(res.headers["x-total-count"] ?? (Array.isArray(res.data) ? res.data.length : 0));
      return { items: res.data, total };
    },
    placeholderData: keepPreviousData,
    ...options,
  });
  const limit = Number(clean.limit) || 24;
  return {
    ...query,
    params: clean,
    items: query.data?.items || [],
    total: query.data?.total || 0,
    pages: Math.max(1, Math.ceil((query.data?.total || 0) / limit)),
  };
}
