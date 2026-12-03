---
slice: OPR.99.0.2.35
candidate_sha: none
artifact_type: guard
verdict: PASS
money_evidence: Source-backed research and local pattern synthesis only; no
  code, Stitch project, dependency, remote database, provider, or deployment
  state changed.
self_check: Read Slice 35 authority and design brief, inspected current
  Classes, Class workspace, Tutors, Settings, shell, account switcher and
  overlay sources, and consulted official product/design references directly.
---

# Kanvise visual reference and pattern board

**Purpose:** a compact reference board for Slice 35 visual planning. These are
pattern references, not templates or product authority. Kanvise standards,
accepted ADRs, current feature owners, and explicit product-owner decisions
remain authoritative.

## Kanvise north star

Kanvise should read as a calm instructional workspace: one clear next action,
visible account context where it matters, concise domain language, and truthful
loading/empty/error/refresh states. Admin, Tutor, and Learner surfaces share
semantic tokens and interaction rules but have different task density.

Borrow structure and interaction principles from the references below. Do not
copy a product’s visual identity, information architecture wholesale, or
capabilities that Kanvise has not approved.

## Reference board

| Official reference | Pattern to borrow | Pattern to avoid | Why it fits Kanvise | Kanvise family informed |
| --- | --- | --- | --- | --- |
| [Google Classroom student navigation](https://support.google.com/edu/classroom/answer/9582544?co=GENIE.Platform%3DDesktop&hl=en) | Keep Home, class work, and People as distinct destinations; expose upcoming work from the home surface; use class-local peer navigation. | Do not copy Classroom labels, card styling, or assume Stream/Grades/Calendar are Kanvise features. | It separates learning work from roster context and gives Learners a predictable return path. | Learner home, Class workspace, Assignments, People/Tutors |
| [Google Classroom homepage guidance](https://support.google.com/edu/classroom/answer/17231999?hl=en-KZ) | Personalize the home surface by role and show only useful modules; allow multiple-role users to switch views intentionally. | Do not turn role labels into authorization or hide every empty module without explaining the state. | Supports Admin/Tutor/Learner capability variants while preserving explicit active-account and resource checks. | Dashboard shell, account context, mobile navigation |
| [TutorCruncher tutor dashboard guide](https://help.tutorcruncher.com/en/articles/14182930-tutor-guide-navigating-your-dashboard) | Lead with actions requiring attention, separate overview from profile, and keep near-term lessons visible. | Do not import money, hours, invoices, or profile fields as Kanvise capabilities. | Reinforces the brief’s “orient before acting” principle and the separation of teaching work from Settings. | Dashboard home, Tutor teaching surface, Settings IA |
| [Canvas Basics Guide](https://community.canvaslms.com/html/assets/Canvas_Basics_Guide.pdf) | Organize learning work into stable modules/topics; make assignment status and keyboard paths visible; keep cross-surface status coherent. | Do not invent Modules, gradebooks, mastery paths, or Canvas terminology. | Gives a useful model for Subject/Assignment/Progress grouping and accessible task state without copying the product. | Learner Classes, Materials, Assignments, Progress |
| [Material 3 app bars](https://m3.material.io/components/app-bars/) | Use a compact page header that names the current destination and exposes only one or two essential actions; use hierarchy rather than heavy elevation. | Avoid oversized hero headers, decorative shadows, and multiple competing primary actions. | Matches the Kanvise brief’s object-header → tabs → panels structure and calm density. | Dashboard shell, Class workspace, Settings, auth |
| [Atlassian empty state guidance](https://atlassian.design/components/empty-state/) and [message guidance](https://atlassian.design/content/designing-messages/empty-state/) | Explain the condition, give the next useful action, use short sentence-case copy, and distinguish empty from loading/error/forbidden. | Do not use a generic illustration or “nothing here” copy to mask a failed request; do not stack several CTAs. | Directly supports the Slice 35 state model and current Classes/Tutors refresh behavior. | Shared async states, Classes, Tutors, Learner panels |
| [Atlassian component overview](https://atlassian.design/components) | Treat dialogs, section messages, inline messages, skeletons, and banners as distinct interaction/state tools. | Do not add a dependency or use a modal for every inline problem; do not assume a `role=dialog` alone proves focus behavior. | Helps inventory existing overlays before choosing a reusable seam, as required by the Slice 35 brief. | Invite/material dialogs, confirmation flows, feedback, payout |
| [Material 3 text fields](https://m3.material.io/components/text-fields/overview) and [dialogs](https://m3.material.io/components/dialogs/overview) | Use persistent labels, clear validation ownership, explicit confirmation context, and short forms that preserve the primary task. | Avoid placeholder-only labels, decorative multi-step explanations, and unowned Help links. | Useful for auth, Class creation, invitations, and Settings while still subject to Kanvise terminology and accessibility standards. | Auth, Class builder, Tutor invitations, Settings |
| [Moodle Design System](https://design.moodle.com/) | Study a real education product system with shared foundations, reusable components, usage guidance, and accessibility requirements. | Do not import Moodle’s branding, course model, or component library; its documentation is a reference, not a dependency decision. | It is closer to Kanvise’s product problem than an aesthetic shot: an education system must stay coherent across learning and administration. | Shared tokens/primitives, Learner workspace, staff workspace |
| [Amanda Gustin — Workbook multi-role education dashboard](https://www.amandagustin.com/portfolio/workbook) | Borrow the research-first discipline: role-specific priorities inside one system, task-focused dashboards, privacy-aware message summaries, responsive proof, and iterative testing. | Treat it as a case study/prototype, not production evidence; do not import attendance, parent, behavior, finance, or four-role capabilities. | Its documented trade-offs are useful for Kanvise’s Admin/Tutor/Learner separation and the requirement to design for interrupted teaching work. | Dashboard home, attendance, mobile proof, capability matrix |
| [Dribbble class-management dashboard collection](https://dribbble.com/search/class-management-dashboard) and [class-dashboard tag](https://dribbble.com/tags/class-dashboard) | Use only for visual motif sampling: density, card grouping, schedule/list compositions, and alternative responsive arrangements. | These are concept shots with mixed fidelity and unknown behavior; reject decorative analytics, generic SaaS gradients, invented metrics, and role-only controls as evidence. | It can widen the visual search space without becoming Kanvise authority, provided every borrowed motif is checked against real tasks and states. | Early moodboard only; Class list/workspace and dashboard composition |
| [Figma Education organization guidance](https://help.figma.com/hc/en-us/articles/17867860467863-Configure-your-Figma-Education-organization) and [Figma for Education resources](https://www.figma.com/education/) | Observe explicit organization/workspace/member/settings separation and the value of reusable community resources as reference material. | Figma’s team/workspace permissions and collaborative file model are not Kanvise tenancy or Class membership; do not copy its IA or assume its access semantics. | It reinforces that Settings, People, workspaces, and permissions need distinct tasks and audiences. | Settings IA, account context, Tutor/Learner membership surfaces |
| [Behance student dashboard search](https://www.behance.net/search/projects/Student%20Dashboard%20Design) and [school-management dashboard example](https://www.behance.net/gallery/184573935/Dashboard-School-management-Design-UI-UX-website) | Use as a visual comparison set for hierarchy, responsive composition, and student-facing density. | Portfolio screens are aesthetic case studies with unknown research, behavior, accessibility, and data truth; never treat counts, charts, or flows as Kanvise requirements. | Useful for critique vocabulary and visual alternatives only after a real Kanvise task/state has been named. | Learner dashboard and progress references; no direct implementation |
| [Pinterest education-dashboard search](https://www.pinterest.com/search/pins/?q=education%20dashboard%20ui) | Use, at most, to collect broad visual themes such as calm instructional surfaces or compact mobile cards. | Pinterest pins are discovery/aggregation artifacts with unclear provenance and no interaction evidence; do not use them for authority, accessibility, copy, or capability decisions. | It is a low-trust aesthetic source, so its only safe contribution is optional moodboard contrast. | Moodboard contrast only; not a component or screen reference |

## Current Kanvise patterns worth retaining

These are observed in the active checkout, not proposed from memory:

| Current source | Good pattern to preserve | Boundary or correction |
| --- | --- | --- |
| `web/src/components/dashboard/shell.tsx` | Session-owned capability loading, setup-required routing, and a shared shell for sidebar/top bar/mobile navigation. | `isAdmin`/`isTutor` is a coarse presentation gate; resource relationship and cross-account authorization remain API-owned. |
| `web/src/components/account/account-switcher.tsx` | Explicit active tutoring-account selection, membership loading, safe account-switch errors, and query clearing after selection. | Every migrated query/key must remain account-scoped; do not infer capability from the selected label alone. |
| `web/src/components/dashboard/programmes/programmes-client.tsx` | Distinct initial loading, initial error, cached refresh warning, successful empty, and filtered-empty states with retry/clear actions. | Continue replacing legacy `programme`/`course` copy at product boundaries with Class/Subject terminology. |
| `web/src/components/dashboard/tutors/tutors-client.tsx` | Independent Tutor, assignment, and invitation panels with local refresh notices and actionable empty states. | Overlay focus entry/trap/restore and Escape behavior still need a shared proof seam. |
| `web/src/components/dashboard/classes/class-workspace-client.tsx` and panels | Object workspace with peer tabs and panel-owned data, suitable as structural reference. | Do not copy its raw colours, local components, or unverified capability assumptions. |
| `web/src/components/dashboard/setup/school-setup-route-client.tsx` | Distinguishes missing setup, session expiry, invalid response, and unavailable service. | Settings audience and public-page meaning remain product-owner decision-pending. |
| `web/src/lib/product-terminology.ts` | Central adapters for Learner, tutoring account, Class/Subject legacy data. | Count- and participation-aware copy helper is still needed; do not scatter singular/plural ternaries. |

## Product-area reference matrix

Each row names two to four higher-trust references first, then optional concept
sources. The pattern is a planning input for a Kanvise component family, not a
request to reproduce a screenshot.

| Area | References | Pattern to borrow | What not to copy | State and responsive variants | Kanvise component/screen family |
| --- | --- | --- | --- | --- | --- |
| State visuals and transitions | [Atlassian empty states](https://atlassian.design/components/empty-state/); [Atlassian message guidance](https://atlassian.design/content/designing-messages/empty-state/); [Moodle Design System](https://design.moodle.com/); [Material 3 app bars](https://m3.material.io/components/app-bars/) | Name the condition, preserve useful context, choose inline/section/banner/dialog deliberately, and make the next action explicit. | Do not use a spinner for every state, replace cached data with a false empty, or use a decorative status colour without text/icon semantics. | Initial loading, successful empty, filtered empty, cached refresh warning, forbidden/session-ended, mutation progress/success/failure; stack panels and keep retry actions reachable on mobile. | Loading/Empty/Error/Refresh primitives, Alert/Status, Page/Workspace Header |
| Dashboard | [TutorCruncher tutor dashboard](https://help.tutorcruncher.com/en/articles/14182930-tutor-guide-navigating-your-dashboard); [TutorCruncher admin dashboard](https://help.tutorcruncher.com/en/articles/14182645-managing-the-administrator-dashboard); [Google Classroom homepage](https://support.google.com/edu/classroom/answer/17231999?hl=en-KZ); Amanda Gustin’s [Workbook](https://www.amandagustin.com/portfolio/workbook) | Surface time-sensitive attention and near-term work first; vary modules by persona while retaining a shared shell; distinguish overview from profile/settings. | Do not import finance, attendance, parent, analytics, or configurable-panel capabilities without Kanvise authority. | Admin/Tutor/Learner views; setup-required, no-attention, stale/refresh, service error; desktop rail becomes compact top/bottom navigation on narrow screens. | Dashboard shell, Dashboard home cards, account switcher, mobile nav |
| Live Classes and teaching | [Google Classroom student navigation](https://support.google.com/edu/classroom/answer/9582544?co=GENIE.Platform%3DDesktop&hl=en); [Google Classroom mobile FAQ](https://support.google.com/edu/classroom/answer/6118390?hl=en); [Material 3 app bars](https://m3.material.io/components/app-bars/); [Canvas Basics Guide](https://community.canvaslms.com/html/assets/Canvas_Basics_Guide.pdf) | Keep Class identity and teaching/learning work close; provide an obvious live-session action, stable class-local navigation, and touch-safe controls. | Do not copy Stream/Meet/Modules semantics, invent a persistent classroom/chat capability, or treat a public share link as membership. | Scheduled/live/ended, preparing, session error, reconnect/retry, enrolled-versus-public-link access; preserve essential controls in narrow/full-screen layouts. | Class workspace, Schedule/Session detail, live Classroom, public live/share exception |
| Payments and money | [TutorCruncher Online Payments](https://help.tutorcruncher.com/en/articles/15869328-online-payments); [TutorCruncher Payment Orders](https://help.tutorcruncher.com/en/articles/14183166-payment-orders); [TutorCruncher payout accounts](https://help.tutorcruncher.com/en/articles/14182932-tutor-guide-payouts-accounts-with-stripe); [Atlassian message guidance](https://atlassian.design/content/designing-messages/empty-state/) | Use a permissioned list/detail pattern, explicit status and timeline, filter chips, and a confirmation surface for consequential actions; distinguish an accounting record from money movement. | Do not copy Stripe/TutorCruncher terminology, provider setup, payout rules, fee semantics, or assume that a payment-order visual means funds were transferred. | Connecting/unavailable, pending, paid, failed, refunded, payout pending, permission denied; tables become labelled cards or horizontally scrollable data, with amount/status always visible. | Payments list, payout modal, status/confirmation primitives, safe money copy |
| Quizzes, Assessments, Assignments | [Canvas Basics Guide](https://community.canvaslms.com/html/assets/Canvas_Basics_Guide.pdf); [Google Classroom student navigation](https://support.google.com/edu/classroom/answer/9582544?co=GENIE.Platform%3DDesktop&hl=en); [Moodle Design System](https://design.moodle.com/); optional [Dribbble class-management collection](https://dribbble.com/search/class-management-dashboard) for visual breadth only | Group work by Class/Subject, show due/submission/feedback status, use stable list-to-detail transitions, and make the next learner or Tutor action obvious. | Do not import gradebook, originality, quiz marketplace, or analytics capabilities; reject concept-shot charts and generic “course” language. | Draft/published, due/submitted/graded/overdue, empty/error/retry, cached refresh, mutation progress; mobile cards retain due/status/action and desktop may add columns. | Assignment list/detail, submissions review, Question Banks/Assessments, status badges |
| Tutors and Learner management | [Google Classroom People](https://support.google.com/edu/classroom/answer/9582544?co=GENIE.Platform%3DDesktop&hl=en); [Figma education organization](https://help.figma.com/hc/en-us/articles/17867860467863-Configure-your-Figma-Education-organization); [TutorCruncher admin dashboard](https://help.tutorcruncher.com/en/articles/14182645-managing-the-administrator-dashboard); Amanda Gustin’s [Workbook](https://www.amandagustin.com/portfolio/workbook) | Separate identity, membership, invitation, assignment, and task attention; make ownership/permission context visible without exposing sensitive detail in shared spaces. | Do not copy Figma teams/workspaces as Kanvise tenancy, import parent/behavior workflows, or expose a role-only “manage” action. | Loading/partial panel failure, no tutors/no learners, invite pending/accepted/expired, active/inactive projection, removal confirmation; mobile uses stacked records and sheets, desktop uses data lists/tables. | People/DataList, invitation flow, Tutor assignments, Learner roster/import, confirmation Dialog/Sheet |

### Optional concept-source use

The [Dribbble class-management collection](https://dribbble.com/search/class-management-dashboard),
[Behance student-dashboard search](https://www.behance.net/search/projects/Student%20Dashboard%20Design),
and [Pinterest education-dashboard search](https://www.pinterest.com/search/pins/?q=education%20dashboard%20ui)
can be placed on a private moodboard beside the higher-trust references. Use
them to compare composition, density, and visual tone only. They do not provide
reliable evidence for keyboard behavior, loading/error states, tenancy,
permissions, real data, or product capability. Any motif retained from them
must be re-expressed through the Kanvise brief, source-backed task, and
accessible component contract.

## Pattern recipes for the first retained families

### 1. Dashboard and mobile navigation

Use a compact shell header, visible active tutoring-account context, and one
contextual action per region. On narrow screens, keep the highest-value
destinations in the bottom navigation and move secondary work into a labelled
More destination. Role visibility must be derived from the active session, not
from a frontend-only role string.

### 2. Class list and Class workspace

Use the current object-header → peer-tabs → coherent-panels structure. The list
should foreground Class name, Subject count, participation mode, Learner count,
publication state, search/filter state, and the next useful action. Panel
refresh failure stays local and preserves useful cached data.

### 3. Tutor and Learner people surfaces

Separate roster identity, invitations, and teaching assignments. A Tutor action
requires active-account membership plus the named Class/Subject relationship;
an Admin action requires the account-wide capability. Learner screens show own
enrolment and own work, never staff controls because a legacy role branch is
visible.

### 4. Forms, auth, and overlays

Keep one clear heading, concise support text, persistent labels, visible focus,
and a primary action whose wording names the task. Use inline or section
messages for recoverable state; reserve dialogs/sheets for focused decisions.
Every retained overlay needs focus entry/trap/restore, Escape, close labelling,
long-content handling, and a narrow viewport variant before it becomes a
shared primitive.

### 5. Settings

First establish the owner-approved audience and task map. Until then, preserve
the current route and make uncertainty visible; do not redesign public-page
branding/visibility or collapse Learner settings into the Admin/Independent
Tutor route.

## Calendar, timetable, and overlay reference set

### Calendar and timetable

| Reference | Pattern to borrow | What not to copy | Kanvise application and states |
| --- | --- | --- | --- |
| [Google Calendar: create an event](https://support.google.com/calendar/answer/72143/?co=GENIE.Platform%3DDesktop&hl=en) | Allow a clear create action and, where appropriate, direct creation from an empty time slot; keep title, time, calendar/context, and Save together. | Do not import Google’s guest, meeting, reminder, or personal-calendar model. Kanvise Session creation must preserve approved Class/Subject/Tutor/account relationships. | `ClassSessionComposer` and Schedule: scheduled/live/completed, validation, save progress, save failure, and retry. Desktop grid can support time-slot entry; mobile should prefer a focused form. |
| [Notion Calendar apps](https://www.notion.com/help/notion-calendar-apps) and [settings](https://notion-img.52byte.com/en-gb/help/notion-calendar-settings) | Treat mobile as a deliberate agenda/one-to-three-day experience rather than a squeezed desktop month grid; make view density and calendar settings explicit. | Do not copy Notion’s connected-workspace model or accept its mobile limitations as Kanvise requirements. | Timetable mobile should use a readable agenda/list or bounded day view; desktop can use week/grid. Preserve account context, timezone, loading, no-session, and stale-refresh states. |
| [FullCalendar accessibility](https://fullcalendar.io/docs/accessibility) and [touch support](https://fullcalendar.io/docs/touch) | Make event interactivity discoverable to keyboard and screen-reader users, label toolbar controls, and use touch-safe selection/scroll behavior. | Do not select or add FullCalendar as a dependency from this reference; do not make drag/resize a requirement before the product task and accessibility contract exist. | `ScheduleRouteClient`, timetable, and Session detail need labelled date navigation, focusable event actions, touch-safe scrolling, and a non-drag alternative. |
| [TutorCruncher dashboard](https://help.tutorcruncher.com/en/articles/14182930-tutor-guide-navigating-your-dashboard) and [paying Tutors for Lessons](https://help.tutorcruncher.com/en/articles/14183050-paying-your-tutors-for-lessons) | Keep upcoming/recent teaching work visible and connect a Session/Lesson to its accounting or completion context without losing the teaching task. | Do not import TutorCruncher’s Lesson, invoice, or Payment Order semantics; Kanvise Session, Class, and money authority remain separate. | Admin/Tutor schedule: assigned versus account-wide visibility, session detail, attendance/recording panels, live/ended state, and safe permission failures. |
| [Cron Calendar](https://www.calendar.com/cron-calendar/) | Use as a low-trust visual reference for dense grid navigation, view switching, and fast schedule scanning. | It is product marketing and not sufficient evidence for accessibility, teaching workflows, or Kanvise capability. Do not copy its visual language or command model. | Optional moodboard comparison only; validate any retained composition against the Kanvise schedule task and mobile rules. |

### Modal, sheet, and focused-form behavior

| Reference | Pattern to borrow | What not to copy | Kanvise application and states |
| --- | --- | --- | --- |
| [Radix Dialog](https://www.radix-ui.com/primitives/docs/components/dialog) | Treat modal content as inert-background interaction; provide an accessible title/description, focus trap, Escape close, focus restoration, and scrollable long-content behavior. | Do not add Radix or another headless dependency as an implied outcome; the page must first inventory and reuse an approved installed seam. | Shared Dialog/Sheet contract for Tutor confirmation, Class invite/material, payment, feedback, and Learner detail overlays. |
| [Atlassian modal-dialog guidance](https://atlassian.design/guidelines/product/components/modal-dialog) | Put a close control in the header, focus the first meaningful control or title, preserve a labelled header/body/footer structure, and restore focus when the modal closes. | Do not make every alert a modal or hide important errors behind an overlay. | Destructive confirmation, edit forms, and payment detail: open, validation error, mutation pending, success/failure, Escape, outside-click policy, and trigger-removal fallback. |
| [Material 3 dialogs](https://m3.material.io/components/dialogs/overview) and [text fields](https://m3.material.io/components/text-fields/overview) | Keep dialog choice scope narrow, use persistent labels and explicit validation, and avoid competing actions. | Do not import Material’s styling or assume a design-system page replaces browser/accessibility testing. | Class/Tutor forms and Settings: labelled fields, server-safe errors, mutation feedback, narrow sheet behavior, and long-content scroll. |
| [Atlassian message and empty-state guidance](https://atlassian.design/content/designing-messages/empty-state/) | Prefer inline/section messages for recoverable errors and concise sentence-case copy that explains the next action. | Do not turn a network failure into a generic empty state or use a toast as the only durable result. | Modal-adjacent errors stay near the affected field/action; cached panel refresh warnings remain in the panel; session-ended/forbidden states remain explicit. |

### Teaching-specific constraints

- A timetable is not a generic calendar: the primary unit is a Kanvise Session
  tied to a Class, Subject, active account, and permitted Tutor/participant
  relationship.
- On narrow screens, prioritise the next Session and the action that matters
  now. A full month grid is optional presentation, not a requirement.
- Live/ended/session-failure states must be distinct from an empty schedule;
  “no sessions” must not hide a failed schedule query.
- A modal must never be the only place where a critical Session, payment, or
  authorization result is available. Preserve a visible page-level or panel
  result when the outcome matters.
- Dragging, recurrence, conferencing, external calendar sync, and extra
  scheduling features remain unresolved unless an owner-approved feature
  document authorizes them.

## Explicit non-copy and non-decision list

- Do not modernize or visually reference the retiring Mock, guest, or
  marketplace surfaces.
- Do not turn the first Join-a-class Stitch screen into evidence that the
  Learner email-link/manual-code flow is implemented. Current `/join` remains a
  Tutor invitation-token flow.
- Do not select a new headless UI dependency from these references.
- Do not import payment, grading, analytics, or role capabilities merely
  because a reference product displays them.
- Do not make Settings, public discovery, Class participation, or join
  semantics product decisions through a visual board.

## Source notes

The external references were opened on 2026-11-11 and are linked above. The
Slice 35 design brief, retained-screen inventory, engineering authority map,
current standards, and active source files were read locally. External
references provide interaction evidence only; they do not override Kanvise
authority.

## Evidence filter

**Production systems and design systems:** Moodle, Google Classroom,
TutorCruncher, Material 3, and Atlassian provide documented behavior,
component guidance, or operating patterns. They are still comparative
evidence, not Kanvise authority.

**Case study:** Amanda Gustin’s Workbook documents research, role constraints,
testing, and trade-offs. It is stronger evidence for process and prioritization
than for reusable UI details.

**Community and aesthetic collections:** Dribbble, Figma Community resources,
Pinterest, and Behance are useful for breadth and visual critique only. Their
screens may be concept shots, templates, or portfolio presentations with no
verified backend behavior, accessibility proof, tenancy model, or state
coverage. They must never justify a new capability, route, dependency, or
visual language by themselves.
