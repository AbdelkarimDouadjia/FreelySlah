// The words for what waits on a person. The server sends codes and counts (api/services/waiting.js);
// both home pages and the assistant show them with the same sentence and the same way in.
import { t, N_ } from "../i18n";
import newRequest from "./newRequest";
import { formatDZD } from "./format";

const WORDS = {
  dispute_buyer: [N_("{{count}} order in dispute"), N_("Open the disputes")],
  dispute_seller: [N_("{{count}} sale in dispute"), N_("Open the disputes")],
  late: [N_("{{count}} commitment is past its deadline"), N_("Deliver or talk to the client")],
  delivery: [N_("{{count}} delivery waits for your review"), N_("Review deliveries")],
  booking_request: [N_("{{count}} appointment request waits for your answer"), N_("Accept or decline")],
  booking_change: [N_("{{count}} appointment has a new time to accept"), N_("See the new time")],
  schedule: [N_("{{count}} client proposed another schedule for your proposal"), N_("Answer the client")],
  team_place: [N_("{{count}} team keeps a place for you until you answer"), N_("Accept or decline")],
  quote: [N_("{{count}} price quote waits for your answer"), N_("See the quotes")],
  agent_role: [N_("{{count}} role is held by an AI agent and waits for you to run it"), N_("Run the agent")],
  proposals: [N_("{{count}} proposal to compare on your open projects"), N_("Compare proposals")],
  task_review: [N_("{{count}} task waits for your review"), N_("Open the tasks to review")],
  scope: [N_("{{count}} change to the scope waits for your decision"), N_("Decide now")],
  due_soon: [N_("{{count}} commitment is due within 3 days"), N_("See the deadlines")],
  tasks: [N_("{{count}} task is yours to work on"), N_("See my tasks")],
  messages: [N_("{{count}} unread message"), N_("Open the inbox")],
  balance: [N_("{{amount}} is available to withdraw"), N_("Withdraw")],
};

/** Ready to show: { key, tone, text, to, action }. A code this version doesn't know yet is left out. */
export const waitingWords = (items = []) =>
  items.filter((x) => WORDS[x.code]).map(({ code, count, to, urgent, amount }) => ({
    key: code,
    tone: urgent ? "urgent" : undefined,
    text: amount === undefined ? t(WORDS[code][0], { count }) : t(WORDS[code][0], { amount: formatDZD(amount) }),
    to,
    action: t(WORDS[code][1]),
  }));

/** For useQuery. Always asked again when a page opens: a list that is out of date says nothing useful. */
export const WAITING = {
  queryKey: ["waiting"],
  queryFn: async () => (await newRequest.get("/users/me/waiting")).data.items,
  staleTime: 0,
};
