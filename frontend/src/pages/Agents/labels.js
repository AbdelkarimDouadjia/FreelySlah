// Words for what the API returns as ids: permissions, refusals, run states, review needs.
import { N_ } from "../../i18n";

export const PERMISSION = {
  "read:input": N_("Read the text you give it"),
  "read:project": N_("Read this project's title, description and budget"),
};

export const CANNOT = {
  hire: N_("Hire anyone"),
  pay: N_("Move or release money"),
  message: N_("Contact anyone"),
  publish: N_("Publish anything"),
  other_projects: N_("Open your other projects"),
  files: N_("Open your files"),
  network: N_("Browse the web or call other services"),
};

// in the order a run goes through them
export const STATES = {
  awaiting_approval: N_("Awaiting your approval"),
  queued: N_("Queued"),
  running: N_("Running"),
  awaiting_review: N_("Awaiting your review"),
  completed: N_("Completed"),
  rejected: N_("Rejected"),
  failed: N_("Failed"),
  cancelled: N_("Cancelled"),
};
export const PATH = ["awaiting_approval", "queued", "running", "awaiting_review", "completed"];

export const EVENTS = {
  created: N_("Prepared"),
  approved: N_("Approved by you"),
  started: N_("Started"),
  output_ready: N_("Output ready for your review"),
  completed: N_("Accepted by you"),
  rejected: N_("Rejected by you"),
  failed: N_("Stopped with an error"),
  cancelled: N_("Cancelled by you"),
  retried: N_("Retried"),
  interrupted: N_("Interrupted by a restart"),
  handed_over: N_("Paused by a restart, back in the queue"),
};

export const CHECK = {
  addressed: N_("Addressed"),
  partly: N_("Partly addressed"),
  not_mentioned: N_("Not mentioned"),
};

export const LANGS = { en: N_("English"), fr: N_("French"), ar: N_("Arabic"), darija: N_("Algerian Darija") };

// The catalog text the API sends (api/services/agents/registry.js), listed so it gets translated.
export const AGENT_COPY = [
  N_("Brief analyst"),
  N_("Project planning"),
  N_("Reads a project brief and returns a structured plan: what is to be delivered, the skills and roles it needs, how the budget could be split, the questions still open and the risks."),
  N_("Usually under 30 seconds"),
  N_("Included while agents are in preview."),
  N_("Project title"),
  N_("What you want, in your own words"),
  N_("Budget (DZD)"),
  N_("Summary"),
  N_("Deliverables"),
  N_("Skills"),
  N_("Roles with a budget split"),
  N_("Open questions"),
  N_("Risks"),
  N_("It plans; it does not price the market. Budget splits are suggestions."),
  N_("It never invents amounts or dates you did not give: it asks instead."),
  N_("Without an AI model it recognises needs from a fixed vocabulary, so unusual projects get fewer details."),
  N_("Delivery checker"),
  N_("Quality assurance"),
  N_("Compares a delivery note with your list of requirements and shows which ones it covers, which it covers partly, and which it never mentions."),
  N_("A second"),
  N_("Requirements, one per line"),
  N_("The delivery note or description you received"),
  N_("Each requirement marked addressed, partly addressed or not mentioned"),
  N_("The words that matched and those missing"),
  N_("It matches words, not meaning: a requirement described in other words can show as not mentioned."),
  N_("It checks what the note says, not the work itself. Open the files before you accept a delivery."),
  N_("Rules engine (no AI model is configured on this server)"),
  N_("Rules engine (word matching, no AI model)"),
  N_("AI model (Anthropic), with the rules engine as fallback"),
];

export const INPUT_LABEL = {
  title: N_("Project title"),
  description: N_("What you want, in your own words"),
  budget: N_("Budget (DZD)"),
  requirements: N_("Requirements, one per line"),
  delivery: N_("The delivery note or description you received"),
};
