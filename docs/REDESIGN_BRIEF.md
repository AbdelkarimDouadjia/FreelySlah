# Redesign brief (Phase 4)

This phase starts after the functional release candidate ([RELEASE_CANDIDATE.md](RELEASE_CANDIDATE.md)).
Its goal is to make FreelySlah look and feel like a professional modern marketplace with its own
identity, without changing what the product does. Every journey covered by the browser suites
must keep working: the suites are the redesign's regression net.

## Who it is for

| Person | Context | What they need to feel |
|---|---|---|
| A client in a wilaya, often on a phone, writing in French, Arabic or Darija | Has a need ("a site for my shop", "a plumber tomorrow") rather than a specification | "I can explain it in my own words, and I'll get the right people" |
| A freelancer or local professional | Builds reputation slowly; many have no reviews yet | "I'm seen, and my time is respected" |
| A team of freelancers and a supervisor | Works together on one project | "Everyone knows what is agreed, what is next and what is paid" |
| A shop owner | Sells products, often cash on delivery | "Orders, parcels and returns are under control" |

## Identity

- **Algerian and multilingual, not a translated clone.** French and Arabic are equals.
  - Arabic is designed right to left from the start, not mirrored afterwards.
  - Typography supports Arabic properly, for example a family with true Arabic and Latin cuts.
  - Darija appears in examples and placeholders where it helps.
- **Trust before flash.** Money held until acceptance, agreed schedules, verified credentials and
  versioned team terms are the product's strengths. The interface should make them visible and
  calm, not hide them in fine print.
- **Its own look.** The design should not copy Fiverr or Upwork:
  - keep the green of the current brand as a starting point;
  - revisit the logo and type;
  - consider a visual language drawn from local craft, but keep it restrained.

## Scope

1. **Design system:**
   - tokens for colour, type, spacing, radius and elevation;
   - components: buttons, inputs, selects, date pickers, cards, tables, tabs, badges, toasts,
     modals, empty and error states;
   - logical (start/end) spacing so RTL works by construction;
   - light theme first, then dark.
2. **Onboarding:** choosing client, freelancer or shop; profile completion, with an honest
   "new on FreelySlah" state for freelancers with no reviews yet; availability set-up.
3. **Project creation:** brief, analysis, questions, roles, dates and dependencies as one guided
   flow. It must show what the AI only suggests.
4. **Team formation:**
   - discovery (suggested, interested, confirmed);
   - versions of the terms, with what changed and who must confirm;
   - team options compared on quality, cost and finish date;
   - the schedule as a timeline that shows dependencies;
   - infeasibility explanations with their remedies.
5. **Dashboards:**
   - client: projects, payments held, what needs my action;
   - freelancer: offers, schedule and capacity, earnings;
   - shop: orders, parcels, returns;
   - admin: queues and reconciliation.
6. **Workspace:** tasks and dependencies, deliverables and reviews, documents, risks, and the
   acceptance checklist.
7. **Marketplace pages:** home, search and results with filters (distance, wilaya, language),
   service, product and profile pages, appointments.
8. **Responsive layouts:** phone first for clients and local professionals; desktop for teams,
   workspaces and dashboards.

## Quality bars

- **Accessibility:** WCAG 2.2 AA.
  - Contrast, visible focus, keyboard paths for every action, labels and errors tied to fields.
  - Screen-reader checks in French and Arabic.
- **States:** every list and form has designed loading, empty, error and refused states. A
  refusal says why and what to do, as the API's error codes already allow.
- **Performance:** no regression in bundle size per route; images responsive and lazy-loaded.
- **Language:** no hard-coded text (the i18n `--strict` check stays in CI). Native-speaker review
  of French and Arabic happens alongside the redesign.

## Not in scope

- New features or workflows (the feature freeze still applies).
- Changes to ranking, optimisation or money logic.
- Public launch. The redesign is followed by a closed beta with real users.

## Deliverables

1. Research notes: a few interviews or observations of real clients and freelancers.
2. Design system in a design tool, then as code: Tailwind tokens and React components.
3. High-fidelity screens for the scope above, in French and Arabic, on phone and desktop.
4. Implementation in small, reviewable commits, with every browser suite green after each one.
5. An accessibility report.
