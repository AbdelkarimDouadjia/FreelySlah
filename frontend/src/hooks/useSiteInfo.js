import { useQuery } from "@tanstack/react-query";
import newRequest from "../utils/newRequest";

const NONE = {};

/** What this server can do (can it send email? is it a demo?) and its fees. Empty until loaded. */
const useSiteInfo = () =>
  useQuery({ queryKey: ["site-info"], queryFn: async () => (await newRequest.get("/meta/site")).data, staleTime: Infinity }).data || NONE;

export default useSiteInfo;
