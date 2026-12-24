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

// document reader: how strongly the document asks for something
export const KIND = { must: N_("Must"), must_not: N_("Must not"), should: N_("Should"), listed: N_("Listed") };
export const GAP = {
  no_requirement: N_("No requirement was found. Look for sentences with must or should, or a list under a title such as Deliverables."),
  no_date: N_("The document gives no date."),
  no_amount: N_("The document gives no amount of money."),
};

// data analyst
export const COLUMN_TYPE = { number: N_("Numbers"), date: N_("Dates"), text: N_("Text"), empty: N_("Nothing") };
export const FIGURE = { sum: N_("Total"), mean: N_("Average"), median: N_("Median"), min: N_("Smallest"), max: N_("Largest") };
export const ISSUE = {
  empty_column: N_("This column is empty."),
  missing: N_("Empty cells: {{count}}."),
  not_a_date: N_("Values that are not dates: {{count}}. They were left out."),
  not_a_number: N_("Values that are not numbers: {{count}}. They were left out of the totals."),
  day_first_assumed: N_("Dates such as 03/04/2026 were read with the day first."),
  separator_assumed_thousands: N_("Numbers such as 1,234 were read as one thousand and more, not as 1.234."),
  separator_assumed_decimals: N_("Numbers such as 1.234 were read as decimals, not as thousands."),
  spelling: N_("The same value is written in several ways: {{variants}}. They were counted together."),
  repeated_rows: N_("Rows that repeat an earlier one exactly: {{count}}. They are included in the totals."),
  uneven_rows: N_("Rows without the same number of cells as the first line: {{count}}."),
  unusual: N_("Values far from the others: {{count}}."),
  rows_left_out: N_("The table is too long. Rows left out: {{count}}."),
  columns_left_out: N_("The table is too wide. Columns left out: {{count}}."),
  no_such_column: N_("No column has this name, so another one was used."),
  not_numeric: N_("This column does not hold numbers, so another one was added up."),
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
  N_("Data analyst"),
  N_("Data and reports"),
  N_("Reads a table such as a sales list, checks it for mistakes, then adds it up: totals, averages, the biggest groups and how the numbers change over time."),
  N_("The table: paste it, or choose an Excel or CSV file"),
  N_("Column to group by"),
  N_("Column to add up"),
  N_("Totals, averages and extremes for each column"),
  N_("Mistakes found, with their row numbers"),
  N_("Totals by group and over time"),
  N_("A report you can print or open in Excel"),
  N_("A few seconds"),
  N_("It reads one table of at most 5,000 rows, with the column names on the first line."),
  N_("It calculates and points out; it does not explain why a number went up or down."),
  N_("When a number or a date can be read two ways, it says which way it chose. Check that before you use the totals."),
  N_("Plain calculation (no AI model)"),
  N_("Document reader"),
  N_("Documents"),
  N_("Reads a specification or a contract and lists what it asks for, the dates, the amounts and what is still undecided, each with the line it comes from."),
  N_("The document: paste it, or choose a Word or text file"),
  N_("Every requirement, marked must, must not, should or listed"),
  N_("Dates and amounts, with their line"),
  N_("Points still undecided"),
  N_("What the document does not say"),
  N_("It finds requirements by their wording (must, should, a list under a title such as Deliverables). One written another way can be missed."),
  N_("It copies the document's own sentences. It does not judge them and gives no legal advice."),
  N_("It reads text only: not scanned pages, drawings or pictures."),
  N_("Rules engine (text patterns, no AI model)"),
  N_("All 72 figures were right on 8 tables made for this test, in French, English and Arabic number formats."),
  N_("On 8 documents we wrote and never used to adjust it, it found 41 of 53 requirements and invented none. It lists the sentences it could not classify, so you can see what it missed. All 16 dates and amounts were right."),
];

export const INPUT_LABEL = {
  title: N_("Project title"),
  description: N_("What you want, in your own words"),
  budget: N_("Budget (DZD)"),
  requirements: N_("Requirements, one per line"),
  delivery: N_("The delivery note or description you received"),
  data: N_("The table"),
  groupBy: N_("Column to group by"),
  measure: N_("Column to add up"),
  text: N_("The document"),
};
