---
slice: OPR.99.0.2.35
screen: projects/16825817924945977163/screens/395ed3caaf0a40e68fff1eeb32451046
artifact_type: review
verdict: CHANGES_REQUIRED
reviewer: dev-review@workshop
reviewed: 2026-11-11
---

# F01 colour-balance and motion critique

## Decision

**Changes required.** F01 is useful rejected-draft evidence for structure and
primitive inventory, but it is not a visual direction to carry into the next
edit. This is a design critique only: it does not approve product behavior,
routes, capabilities, dependencies, or a Stitch mutation.

The exact reviewed screen is the private Stitch screen
`395ed3caaf0a40e68fff1eeb32451046`, titled “Kanvise — F01 Shared
Component-Foundation Board”, at 2560×11886 desktop. The review inspected its
rendered screenshot and HTML/CSS, including the declared `#2E2877` primary,
`#994704` accent, card treatment, and motion classes.

## What is working

- Warm canvas, quiet surfaces, Poppins, dark foreground text, and restrained
  borders are aligned with the Kanvise design brief and UI standard.
- The board makes useful state and overlay contracts visible: initial loading,
  successful empty, cached refresh, mutation feedback, dialog, and sheet.
- The object-header → tabs → panels structure is a sound reference pattern.

## Colour and hierarchy corrections

1. **Reduce indigo to an action/navigation role.** The screenshot repeats
   indigo in the brand mark, title/eyebrow treatments, primary buttons, active
   tabs, links, selected states, focus examples, and several status examples.
   That makes every region feel selected and weakens the teaching workspace’s
   calm hierarchy. Keep indigo for the primary action, selected navigation,
   links, and an intentional hero variant. Use `dashboard-foreground` for the
   page/entity title and neutral foreground/muted roles for most labels.

2. **Make the brown accent a cue, not a persona colour.** The Tutor brown dot
   in the persona legend is a new semantic implication: it can read as a role
   or capability encoding, while the approved brief defines brown as a
   restrained teaching accent. Use it for a short instructional eyebrow or one
   local teaching cue. Do not colour Admin/Tutor/Learner identity pills as a
   three-colour legend unless a named product decision defines that meaning.

3. **Restore neutral status semantics.** Green, amber, rose, and indigo
   statuses should remain reserved for their semantic state roles and always
   pair with text/icon. “In Progress” should not borrow the primary action
   colour merely because it is active. Do not use accent colour to make a card
   or metric feel important; let type, spacing, and placement do that work.

4. **Stop making every section a card.** The long board is a repeated grid of
   rounded white cards with borders and shadows. For the next edit, reserve a
   panel surface for a real interaction boundary, use warm canvas and tonal
   grouping for ordinary sections, and retain one restrained elevation recipe.
   The product should read as an instructional workspace, not a generic SaaS
   card catalogue.

5. **Simplify content hierarchy.** Keep one H1, one concise support sentence,
   and one contextual primary action per region. The board may expose tokens and
   variants for inspection, but the product examples should not make the
   system-documentation labels, token names, and persona legend compete with
   the user’s teaching task.

## Motion direction

Motion should explain a state change, preserve orientation, and then stop. It
should never manufacture urgency or make a stable status look live.

- Keep a short, restrained opacity/transform transition for hover, focus,
  tab/selection, disclosure, and sheet entry. Prefer roughly 150–220ms,
  ease-out, with no layout jump. Use motion on the affected control or panel,
  not the whole page.
- Keep a layout-matching skeleton animation only for initial loading and make
  the pulse/shimmer subtle. The current infinite `skeleton-pulse` is acceptable
  only when it is state-owned and reduced-motion-safe; it must not remain on
  cached content or a successful empty state.
- Remove `animate-ping` from “Unmounting cache...” in the next edit. Cache
  invalidation is not an alert and a perpetual expanding dot implies an urgent
  event without a user-facing task.
- Do not use an infinite `animate-pulse` for an ordinary “In Progress” status.
  Use a static label/icon and reserve motion for a genuinely active operation
  where it helps the user understand that work is ongoing.
- Keep a spinner on a pending mutation control only while that mutation is
  running, prevent duplicate submission, and expose the final persistent
  result where it matters. Do not use spinner motion as a general loading
  substitute.
- Treat `transition-all` and active scale as suspicious defaults. Transition
  only the named visual properties that communicate the interaction; do not
  shift button geometry or make every click bounce.
- Add a global reduced-motion rule covering custom keyframes, utility
  animations, smooth scrolling, and route/component transitions. With
  `prefers-reduced-motion: reduce`, remove non-essential looping motion and
  keep only immediate state changes or a short non-looping transition.

## Anti-generic constraints for the next F01 edit

- One indigo primary action per region; no indigo page-title treatment.
- No colour-coded persona legend unless its semantic meaning is explicitly
  approved; persona differences come from capability and content, not hue.
- No more than one elevated card treatment in a local example group; prefer
  canvas, tonal surfaces, spacing, and borders for structure.
- Brown appears only as a restrained instructional cue, never as a competing
  action or global status colour.
- Every animated element must name the state it explains, have a stopping
  condition, and specify reduced-motion behavior.
- Keep the board as planning evidence. Do not copy its HTML into product code,
  and do not infer route coverage or capabilities from its examples.

## Authority and residue

This critique follows `docs/engineering/standards/07-ui-design-accessibility.md`,
the Slice 35 design brief, and the current F01 screen evidence. Browser,
screen-reader, contrast-tool, and reduced-motion runtime checks were not run;
this review is based on the exact Stitch screenshot and HTML/CSS inspection.
The next edit still needs rendered comparison and accessibility verification.
