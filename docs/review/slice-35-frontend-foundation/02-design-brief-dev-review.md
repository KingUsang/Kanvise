# Kanvise design brief and product references

**Slice:** `OPR.99.0.2.35` / `35-frontend-foundation`  
**Prepared by:** `dev-review@workshop`  
**Status:** planning evidence; not approval to implement product behavior, add a dependency, or decide Settings meaning.

## Outcome

Kanvise should feel like a calm instructional workspace: the next teaching or
learning action is obvious, the active tutoring-account context is visible, and
late or failed data is explained without replacing useful content with a false
empty state. The visual system should be quiet enough for teaching work and
specific enough that Admin, Tutor, and Learner surfaces feel related without
being identical.

This brief follows the current domain, frontend, UI/accessibility, and testing
standards. The current Class workspace supplies structural ideas only; its raw
colours, legacy copy, local controls, and oversized implementation are not
design authority.

## Product principles

1. **Orient before acting.** Every retained workspace starts with one clear
   title, the account context where relevant, concise supporting text, and one
   contextual primary action.
2. **Show the work, not the machinery.** Use Class, Subject, Session, Learner,
   Tutor, Assignment, and Quiz in product copy. Keep `school`, `centre`,
   `course`, `programme`, and legacy wire names at adapter boundaries only.
3. **Trust the state.** Initial loading, successful empty, cached refresh
   failure, forbidden/session-ended, and mutation outcomes are visibly distinct.
   Useful cached data stays on screen during refresh failure.
4. **Structure before decoration.** Hierarchy comes from type, spacing,
   grouping, and semantic surfaces. Colour is not a substitute for structure.
5. **One system, three needs.** Admin/Tutor share the dashboard system; Learner
   gets a simpler mobile-first task surface using the same tokens, controls,
   feedback, and accessibility semantics.

## Proposed visual language

These are planning roles to validate against the existing token implementation,
not a request for new raw values.

| Concern | Kanvise role | Use | Avoid |
|---|---|---|---|
| Type | Poppins with system fallback | Clear titles, readable body, compact data labels | Display-heavy novelty type or arbitrary per-page scales |
| Page title | `dashboard-foreground` | One h1, 24px narrow / 30px desktop | Indigo titles except an explicit hero variant |
| Primary action | Indigo semantic action | One main action per region; selected nav and links | Using accent colour for every button |
| Accent | Restrained brown/amber semantic accent | Eyebrow, small emphasis, teaching cue | Competing with the primary action |
| Feedback | Success/warning/danger/info roles | Surface + border + text + icon; never colour alone | Raw provider text or toast-only recovery |
| Surfaces | Warm page background, white/quiet panels | Separate workspace, panel, and status regions | Decorative gradients and shadow stacks |
| Spacing | Shell gutters 16px narrow / 40px desktop; 32px sections | Stable rhythm and density | Page-local second gutters |
| Shape | 8px controls, 12px panels, 16px dialogs/sheets | Predictable grouping | Arbitrary radius and shadow recipes |
| Elevation | One restrained card shadow | Surface separation where borders are insufficient | Shadow as the primary hierarchy mechanism |
| Focus | Semantic 2px external focus indicator | Keyboard-visible without layout shift | Border-width changes or double border/ring |

## Content hierarchy and page anatomy

Each route should have one h1. The normal dashboard header is:

```text
[short breadcrumb or eyebrow]
Class name                                      [one contextual action]
Concise account/object context
------------------------------------------------
[peer tabs or filters with active state]
[useful content panels, each owning its own state]
```

Classes should foreground the object and its teaching work: Overview,
Schedule, Subjects, Learners, and other approved peer views only. Tutors should
foreground people-management tasks and assignment context, not a decorative
summary. Settings must first have an owner-approved audience/task map; this
brief deliberately does not choose whether its primary job is account profile,
public-page management, personal settings, or a combination.

Empty states should name the condition and next task: create a Class, invite a
Tutor, change a filter, or retry. They must not use creation-first copy when a
read failed. Mutations should show pending state on the affected control and a
persistent result where the result matters.

## Surface-specific direction

### Classes

- List header: “Classes”, short task description, one primary “Create Class”
  action where capability permits.
- Search/status filters sit beside the list and use validated URL state; the
  active filter and clear action remain visible on narrow screens.
- Rows/cards expose Class name, Subject count, participation mode, Learner
  count, publication state, and the next useful action without hiding critical
  data on mobile.
- Class workspace retains the object-header → peer-tabs → coherent-panels
  structure. Panel refresh failures remain local and preserve cached content.
- Enrolment-link controls must be rewritten only after the actual task is named
  and the approved domain distinguishes public/share-link behavior from
  authenticated Class membership.

### Tutors

- Make the information architecture explicit: Tutor list, invitations,
  teaching assignments, and relevant account actions are separate concepts.
- Show account context and capability-based actions; do not imply that a role
  label alone grants access to every Class or Subject.
- Invitation and removal flows use one accessible confirmation seam and give
  confirmed clipboard success/failure, with a selectable-link fallback if copy
  is unavailable.
- Independent panel failures remain independent. A failed assignment overview
  must not erase a successfully loaded Tutor list.

### Settings

- Preserve the current uncertainty. First produce an owner-approved task map
  for Admin/agency and Independent Tutor contexts.
- Until that decision exists, do not rename public-page fields, remove
  branding/visibility tasks, or collapse Learner settings into this route.
- Once approved, use the same header, field, save/discard, feedback, and
  responsive primitives as the other dashboard surfaces.

## One-to-one and Group copy strategy

Use named domain helpers, not scattered sentence fragments:

```text
participationNoun(one_to_one, 1) -> "Learner"
participationNoun(group, 1)      -> "Learner"
participationNoun(group, 3)      -> "Learners"
participationSummary(one_to_one, 1) -> "1 Learner"
participationSummary(group, 3)      -> "3 Learners"
```

The helper must receive authoritative participation mode and count, handle
unknown/loading counts without inventing a number, and remain localization-
ready. It must not silently change Class creation defaults or enforce the
One-to-one limit in UI; those are domain/API decisions. Avoid “students” in
new copy even when the legacy response field remains `student`.

## Responsive and accessibility requirements

- Design and test narrow, tablet, laptop, and wide layouts. Actions wrap or
  move into an intentional menu; nothing depends on hover.
- Tables keep essential columns in a visibly scrollable region or become
  labelled cards/data lists. Do not hide identity, status, or the primary
  action to make a screenshot fit.
- Sheets and dialogs account for mobile safe areas, close controls, Escape,
  focus entry/trap/restore, labelling, and nested interaction.
- All controls have programmatic labels and visible focus. Status updates use
  appropriate live regions without repeating noisy announcements.
- Capture planned and delivered screenshots for Admin, Tutor, and Learner
  journeys at all required viewports, plus browser keyboard interaction and
  serious/critical accessibility results.

## Reference products and extracted principles

These are official product/help surfaces used as interaction evidence. They are
not Kanvise authority and are not templates to copy.

### Google Classroom

[About Classroom](https://support.google.com/edu/classroom/answer/6020279?hl=en)
and [Classroom student navigation](https://support.google.com/edu/classroom/answer/9582544?co=GENIE.Platform%3DDesktop&hl=en)
show a useful separation of class-level tasks: Stream, Classwork, and People.
The official guide also exposes a home page with active classes and a “Due
soon” module, while classwork is organized under topics and People owns roster
actions.

**Principles borrowed:** separate communication, learning work, and people
management; put the next due work near the home surface; use object-local peer
navigation; keep roster actions in the people context. Kanvise should translate
these into its own Class/Subject/Session model, not copy Classroom labels or
layout.

### TutorCruncher

[TutorCruncher’s official tutor dashboard guide](https://help.tutorcruncher.com/en/articles/14182930-tutor-guide-navigating-your-dashboard)
describes an at-a-glance dashboard with actions requiring attention, recent and
upcoming Lessons, a separate Overview view, and a My Profile view.

**Principles borrowed:** lead with actionable exceptions and near-term work;
keep a summary view distinct from profile/account maintenance; show a small
amount of trend or workload context only when it supports a teaching decision.
Kanvise must use its own Session, Class, and account terminology and must not
invent financial or workload capabilities from this reference.

### Canvas

The official [Canvas Basics Guide](https://community.canvaslms.com/html/assets/Canvas_Basics_Guide.pdf)
documents Modules as a way to organize learning content by unit, week, or
topic, and notes keyboard alternatives for drag-and-drop organization. It also
describes assignment status/progress and accessible keyboard shortcuts.

**Principles borrowed:** use stable grouping and progressive disclosure for
learning work; provide a non-drag alternative wherever ordering or movement is
supported; make progress/status visible without relying on colour alone. Canvas
features such as modules, mastery paths, or gradebooks are not proposed Kanvise
capabilities.

## Planned reference mockups

Before visual implementation, create three low-fidelity, source-backed
reference screens in the repository’s review/proof area:

1. **Admin Class list/workspace:** account context, filterable Class list, one
   primary action, initial/empty/refresh-error states, and narrow layout.
2. **Tutor teaching surface:** assigned Classes/Sessions, attention state,
   panel-level recovery, and mobile action priority.
3. **Learner Class view:** compact mobile-first navigation, upcoming work,
   clear Session/Assignment state, and session-ended/retry behavior.

Each mockup must annotate hierarchy, semantic roles, copy rationale, and
responsive changes. A Settings mockup waits for the explicit audience/task
decision. The mockups are planning evidence and require comparison with actual
rendered screens before the foundation is accepted.

## Explicit non-goals and approval gates

- No product code, schema, route, API, authentication, tenancy, or deployment
  change is authorized by this brief.
- No new headless/UI dependency is selected. Existing dependency inventory and
  focus behavior must be checked before any dependency proposal.
- No standalone Mock/guest/marketplace modernization or cosmetic rename.
- No decision on Settings audience, public-page meaning, enrolment/share-link
  semantics, or Class-mode behavior.
- No claim of repository-wide convergence from representative pages.

The product owner must explicitly approve any named decision that changes
Settings meaning, public copy/behavior, Class participation behavior, or a
dependency/architecture boundary.

## Evidence limits

This is a planning brief based on current standards, Slice 35 scope, the Slice
33 frontend inventory, and the current implementation audit. No browser,
screen-reader, screenshot, full build, runtime database, provider, or
deployment gate was run while preparing it.
