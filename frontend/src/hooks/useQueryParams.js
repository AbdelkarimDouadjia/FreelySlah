import { useSearchParams } from "react-router-dom";

/** Read/write filter state in the URL so lists are shareable and survive refresh. */
export default function useQueryParams(defaults = {}) {
  const [params, setParams] = useSearchParams();
  const values = { ...defaults };
  params.forEach((v, k) => {
    values[k] = v;
  });
  const set = (patch, { resetPage = true } = {}) => {
    const next = { ...values, ...patch };
    if (resetPage && !("page" in patch)) delete next.page;
    const clean = Object.fromEntries(
      Object.entries(next).filter(([k, v]) => v !== undefined && v !== null && v !== "" && v !== defaults[k])
    );
    setParams(clean, { replace: true });
  };
  return [values, set];
}
