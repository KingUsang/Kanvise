---
slice: OPR.99.0.2.35
candidate_sha: b1a762b5ea1f4aa89ce9c0c1ebb6a0a7
artifact_type: review
verdict: CHANGES REQUIRED
money_evidence: Read-only Stitch and source critique; no Stitch mutation,
  download persisted to the repository, product code, route, API, or schema
  changed.
self_check: Inspected the exact Stitch screen, Slice 35 design brief and
  inventory, current /join implementation, auth continuation, and product
  terminology. Separated visual edits from owner-decision and implementation
  boundaries.
---

# Slice 35 Wave 3 — first Join-a-class Stitch screen critique

**Screen:** `projects/16825817924945977163/screens/b1a762b5ea1f4aa89ce9c0c1ebb6a0a7`  
**Title:** `Auth 01 — Join a class — Desktop — Normal`  
**Scope:** critique only; no Stitch mutation or product implementation.

## Verdict

**CHANGES REQUIRED before this is an accepted product reference.** The screen
is visually coherent and the privacy intent is directionally good, but it
currently presents an unapproved Learner Class-code flow as if it were an
available product path. The current `/join` source is a Tutor
invitation-token flow, while the Learner email-link/manual-code flow is
explicitly planning input only.

## Source and authority findings

1. **Do not treat this as the current `/join` screen.**
   `web/src/app/join/page.tsx` previews and accepts a Tutor invitation token,
   checks the invited email, and continues through Tutor account creation or
   acceptance. It does not accept a Class code, resolve a Class preview, or
   provide a Learner join flow.

2. **Keep the Learner concept explicitly provisional.**
   The Slice 35 inventory records email-link/manual-code Class joining as the
   owner’s planning intent and says it does not authorize a route, API, or
   schema change. The screen may be used as a planning mockup only after its
   label and handoff state make that boundary visible; it must not be used as
   evidence that the flow exists or is approved.

3. **Preserve the privacy pattern, subject to API design.**
   “Show the Class and tutoring account before you confirm joining” is a good
   non-disclosing direction only if the future resolver returns a safe,
   explicitly joinable projection. Error states must not reveal whether an
   arbitrary code maps to another account or Class. This screen does not
   authorize that resolver or its response shape.

## Actionable design edits

### Required before the next critique

- Change the content contract to one of two clearly named concepts: a
  **planning-only Learner “Join a Class” mockup**, or the current **Tutor
  invitation** flow. Do not merge the two. If the planning mockup remains,
  annotate its status in the project/brief and avoid presenting it as the live
  `/join` implementation.
- Remove or rewrite the three-step panel until the owner-approved flow exists.
  “Sign in or create account” and “Review Class and join” currently imply
  implemented continuation, account creation, and Class preview behavior.
  Keep only steps that are intentionally being explored, or label the panel as
  a proposed flow.
- Replace the populated-looking `AB7K9Q` normal-state value with an empty
  field and a placeholder/example treatment. A design reference must not look
  like a valid code has already been accepted.

### Strong visual and content refinements

- Use sentence case for `Class code` and `How joining works`; reserve uppercase
  styling for small, genuinely semantic metadata. The current all-caps labels
  add noise and conflict with the brief’s calm instructional hierarchy.
- Remove the decorative orange dot beside the side-panel heading unless it
  carries a defined semantic status. It currently reads as generated-design
  decoration rather than product information.
- Reduce the oversized 2560×2048 canvas and large blank top region. Bring the
  form and supporting explanation into a tighter responsive composition with a
  deliberate narrow/mobile variant; the primary action should remain obvious
  without a long scroll.
- Remove `Calm instructional workspace.` from the footer. That is internal
  design-brief language, not user-facing product copy. Keep Terms/Privacy only
  if their links are real; remove or define `Help` because no current `/help`
  route is represented in the retained-route inventory.
- Reduce repetition between the subtitle, the three-step panel, the invitation
  note, and the security note. Keep one concise explanation near the field and
  one privacy reassurance near the preview/confirmation step.

## Capability and state coverage to add in the next variant

- Empty, malformed, expired, already-used, forbidden, and service-unavailable
  code states must be distinct where the future API can distinguish them, while
  cross-account existence remains non-disclosing.
- Sign-in/register continuation must preserve the pending join intent; the
  current auth code/register implementation supports existing continuation
  patterns, but this Class-code flow is not implemented by those files.
- Show the active Learner/account relationship only after the approved resolver
  confirms it. Do not infer membership or entitlement from a role label alone.
- Provide keyboard-visible focus, clear input labelling, paste behavior, and a
  mobile layout. The close icon inside the field needs an accessible name and
  should have a defined clear/reset behavior.

## Exact references

- Stitch screen: `stitch://projects/16825817924945977163/screens/b1a762b5ea1f4aa89ce9c0c1ebb6a0a7`
- Current implementation: `web/src/app/join/page.tsx`
- Auth continuation: `web/src/app/auth/login/page.tsx` and
  `web/src/app/auth/register/page.tsx`
- Slice 35 planning boundary: `docs/review/slice-35-frontend-foundation/02-design-brief-dev-review.md`
- Retained-screen and capability inventory:
  `/home/kingusang/.openrig/workspace/missions/deviation-remediation/slices/35-frontend-foundation/proof/stitch-retained-screen-capability-inventory-20261111.md`

No product decision, route, API, schema, Stitch project, or code change is
approved by this critique.
