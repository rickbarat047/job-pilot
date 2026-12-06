# JobPilot — Momentum Design System v2

**Status:** Design specification approved for implementation planning; visual tokens and components are not yet implemented.  
**Direction:** Career Momentum OS × Editorial Career Studio  
**Theme:** Dark-first  
**Personality:** Premium, calm, confident and approachable  
**Version:** 2.0 · 5 December 2026

This document defines the target design language for the public website and the authenticated product. The website redesign is the first implementation milestone; the authenticated application will adopt the same system in a subsequent milestone.

## 1. Brand idea

### Positioning

JobPilot is a career-momentum workspace: it helps people discover relevant opportunities, understand why a role may fit, prepare honest application materials and keep control of every next step.

The experience should feel like a capable career partner, not a generic chatbot, a job-board clone or a noisy productivity dashboard.

### Brand attributes

- **Intelligent:** clear explanations and useful next steps, not AI theatre.
- **Trustworthy:** honest CV-based content, explicit approval and visible user control.
- **Progressive:** a sense of movement and momentum without pressure or gamification.
- **Human:** editorial typography, warm language and calm pacing.
- **Capable:** precise, well-structured product interfaces.

### Signature idea: The Opportunity Signal

JobPilot's recognisable visual signature is a signal moving through a field of opportunities.

A calm crowd of opportunity cards flows through the hero; one relevant role is highlighted, an AI match explanation types in, and the opportunity travels along the Momentum Line into a review-ready state. This is the website's primary storytelling moment and is inspired by the interaction pattern in [Cold Email Crowd Hero by floo.design on 21st.dev](https://21st.dev/?preview=%2F%40floodesign%2Fcomponents%2Fcold-email-crowd-hero).

Translate the original sales/outreach semantics into the career workflow. The visual signal means “this role may fit your profile”, not a lead/buying signal. The animated transfer ends at “Draft ready for your review”, never at an automatic submission or fictitious employer reply.

The Momentum Line remains the supporting visual language for the workflow further down the page. Use it in progress and process storytelling, not as a universal decoration, fake chart or loading spinner.

### Brand voice

- Direct, supportive and specific.
- Confident without claiming guaranteed interviews, offers or outcomes.
- Explain what the product does and what the user remains responsible for.
- Prefer concrete verbs: discover, compare, prepare, review, approve, track.
- Avoid hype such as “revolutionary”, “fully autonomous career magic” or “land your dream job instantly”.

## 2. Colour system

The target palette is a deep pine-charcoal foundation, warm editorial text, emerald intelligence and a restrained lime momentum accent. The lime is a recognition colour, not a background colour for entire pages.

### Dark foundation

| Token | Value | Purpose |
|---|---:|---|
| Canvas | #0A100D | Main page background; forest-tinted near-black |
| Surface | #111A15 | Standard cards, navigation and content sections |
| Surface raised | #17231C | Dialogs, menus, elevated cards and active panels |
| Surface inset | #0D1511 | Inputs, code/data wells and recessed areas |
| Surface contrast | #1D2A22 | Hover, selected neutral and nested surfaces |
| Border subtle | #26352C | Standard dividers and card edges |
| Border strong | #3B4C40 | Emphasised separators and focused group boundaries |
| Text primary | #F1F3E8 | Headings and primary copy; warm ivory |
| Text secondary | #B4BFB3 | Body copy and supporting labels |
| Text tertiary | #879489 | Metadata and lower-priority information; do not use for essential instructions |

### Brand accents

| Token | Value | Purpose |
|---|---:|---|
| Momentum lime | #D3ED77 | Primary high-intent CTA, active progress node and rare emphasis |
| Momentum foreground | #172015 | Text/icon on the lime surface |
| Emerald | #4BC8A2 | Links, active navigation, selected states and secondary highlights |
| Emerald muted | #173A30 | Soft emerald surface on dark backgrounds |
| Emerald text | #A0E8CC | Text/icons on emerald-muted surfaces |

### Semantic colours

| Meaning | Value | Rules |
|---|---:|---|
| Success | #63D6A5 | Completed, verified and successful actions |
| Warning | #E8B96D | Pending attention, caution and time-sensitive notices |
| Danger | #FF8178 | Destructive actions and errors |
| Information | #87BDF2 | Neutral information and help |

Semantic colours must be paired with text, icons or shape changes. Never communicate application status by colour alone.

### Data visualisation palette

Use a deliberately small set: Momentum lime #D3ED77, emerald #4BC8A2, sky #87BDF2, lavender #C4A6F0 and warm orange #E7A879. Use labels, legends and patterns where multiple series must be distinguished. Do not use the palette as a decorative gradient.

### Token behaviour

- Keep the colour roles semantic so components do not hardcode hex values.
- Lime is reserved for one primary action or one high-value moment per view; do not make every button lime.
- Emerald is the everyday interactive accent.
- Dark surfaces must remain visibly distinct through value and border contrast, not just shadows.
- Avoid pure black, pure white, neon glow, large gradient fields and the default purple “AI” palette.
- When the palette is implemented, verify text and control contrast against WCAG 2.2 AA: at least 4.5:1 for normal text and 3:1 for large text and meaningful interface graphics.

### Light theme

Dark is the default and reference theme for v2. The existing light theme should not be deleted as part of the website-only implementation. If light mode remains user-selectable, it must be mapped intentionally to the same brand roles and tested for contrast; it must not be an accidental inversion of the dark palette.

## 3. Typography

Use two type voices, both already compatible with the current project setup:

- **Interface:** Inter variable. Use for navigation, body text, forms, labels, tables, buttons and data.
- **Editorial display:** the existing serif display stack (Iowan Old Style / Palatino / Georgia fallback). Use selectively for hero statements, section headlines and short brand statements.

Do not add a third font family during the website redesign. Avoid loading a new remote font solely for decoration.

### Type scale

| Role | Desktop | Mobile | Notes |
|---|---:|---:|---|
| Hero display | 64–76px | 42–50px | Serif, tight leading, short line lengths |
| Section headline | 40–48px | 32–38px | Serif, usually 1–3 lines |
| Page headline | 32–40px | 28–34px | Serif or Inter semibold depending on context |
| Card heading | 18–22px | 17–20px | Inter semibold |
| Body lead | 18–20px | 17–18px | Relaxed line-height, max-width 60–68ch |
| Body | 15–17px | 15–17px | Inter regular |
| UI label | 13–14px | 13–14px | Medium/semibold |
| Metadata | 12–13px | 12–13px | Secondary only; never essential content |

Use tabular numerals for percentages, dates, counts and match scores. Keep long-form body line-height around 1.55–1.7. Display headlines should use restrained negative tracking and never become so tight that letters collide on mobile.

## 4. Layout and spacing

- Base spacing unit: 4px. Use an 8px rhythm for most component spacing.
- Main marketing content width: 1200–1280px, centred.
- Long-form/legal content width: 680–760px.
- Hero: asymmetric two-column composition on wide screens; stacked with copy first on mobile.
- Standard section vertical spacing: 88–120px desktop, 56–76px mobile.
- Standard card padding: 20–28px.
- Keep a strong hierarchy between page canvas, section surface, card surface and inset content.
- Prefer a few large editorial compositions over a dense grid of identical cards.
- Use generous whitespace intentionally; do not fill empty space with decoration.

### Responsive breakpoints

Use the project's Tailwind breakpoints as the baseline: 640px, 768px, 1024px and 1280px. Design and verify intermediate widths too; the layout must not depend on a single breakpoint. No horizontal scrolling at 320px.

## 5. Shape, borders and elevation

| Element | Target shape |
|---|---|
| Inputs and compact controls | 10–12px radius |
| Buttons | 12–14px radius |
| Standard cards | 16–20px radius |
| Hero/product showcase | 24–28px radius |
| Pills | Fully rounded only for short status/metadata labels |

Use one-pixel borders as the primary surface separator. Shadows should be soft and low-contrast, with a contact shadow before any ambient shadow. Do not use large glowing shadows, thick gradient borders or a rounded container around every small piece of text.

## 6. Component language

### Buttons

- Primary: Momentum lime fill with dark foreground; one dominant action per section.
- Secondary: emerald/quiet surface or transparent outline.
- Tertiary: text action with a clear hover and focus state.
- Destructive: semantic danger treatment and confirmation where the action is irreversible.
- Minimum height: 44px for touch controls.
- Include default, hover, pressed, focus-visible, disabled and loading states.
- Button labels describe outcomes: “Start your job search”, “Explore the product”, “Download for Android”.

### Links

- Use emerald for inline links on dark canvas.
- Use underlines for body-copy links where colour alone may be missed.
- Navigation links should have a generous hit area and a visible active/focus state.

### Cards and panels

- A card exists to group a meaningful action or information set, not just to decorate the page.
- Use surface, border and spacing to establish hierarchy.
- Feature panels may use an asymmetrical layout or one accent edge.
- Do not put cards inside cards repeatedly.
- Hover movement should be subtle and should not make static content feel clickable.

### Status and badges

Use one consistent semantic mapping for saved, matched, prepared, awaiting approval, submitted, interview and completed states. Display the state in readable text. Match labels must not suggest hiring probability or guaranteed outcomes.

### Inputs

- Mobile text inputs must render at 16px or larger to avoid iOS zoom.
- Labels remain visible; placeholders are not labels.
- Provide clear help, validation, error and disabled states.
- Use a visible focus ring with sufficient contrast and spacing.

### Icons

Use Lucide consistently, with a common 1.75–2px stroke feel. Pair uncommon icons with labels. Do not use emoji as primary navigation or status iconography.

## 7. Motion and interaction

- Typical hover/focus transitions: 140–180ms.
- Menus, sheets and section reveals: 180–240ms.
- Use a restrained ease-out curve; avoid spring overshoot on core product controls.
- The Momentum Line may draw in once when it enters view, but the content must remain visible if JavaScript or IntersectionObserver fails.
- No parallax, cursor-follow effects, floating blobs, autoplaying hero video or constant shimmer.
- Respect prefers-reduced-motion: remove non-essential movement and reveal content immediately.
- Avoid layout shifts when images, fonts, previews or asynchronous content load.

## 8. Imagery and product previews

- Product UI is the primary visual proof. Prefer clear screenshots of actual JobPilot screens over generic stock photography.
- Use screenshots only when the current build and data state are representative. Hide or anonymise personal information.
- If a composed preview is not an actual screenshot, label it “Illustrative preview”. Do not fabricate live metrics, employers, testimonials or user outcomes.
- Keep screenshots crisp, cropped intentionally and readable at the intended display size.
- If photography is used, it should feel candid, grounded and contemporary; avoid corporate handshake stock photography and generic AI robot imagery.
- Do not use image assets as a substitute for showing the product.

## 9. Accessibility and quality bar

- Target WCAG 2.2 AA.
- Every interactive element has a visible focus-visible state.
- All controls have accessible names and correct semantics.
- Touch targets are at least 44×44px where practical.
- Do not rely on colour alone for status, errors or progress.
- Keep text readable at 200% zoom and at narrow viewports.
- Use semantic heading order, landmarks and skip links.
- Support keyboard navigation and Escape dismissal for dialogs/menus.
- Respect prefers-reduced-motion and user theme preference.
- No horizontal overflow at 320px.

## 10. Implementation boundary

The website and authenticated application must share one brand language, but they will be implemented in separate milestones.

The current theme provider defaults to light, and the app uses the same global semantic CSS variables as the public website. A website-first rollout must not accidentally leave the authenticated application half-restyled. Introduce the v2 brand primitives and scope the first implementation to the marketing shell, or deliberately coordinate a shared-token migration with the application-shell milestone. Do not silently switch global tokens and leave every app page in an unfinished intermediate state.

No backend, authentication, database, job-discovery, CV-generation, automation or application-submission behaviour is part of this design-system change.


### Semantic CSS variable mapping

These are the semantic roles to map into the existing Tailwind v4 theme. The marketing implementation may scope these aliases on its root wrapper during the website-first rollout; the authenticated application adopts the same values in its later redesign.

| Existing semantic variable | v2 dark value |
|---|---:|
| --background | #0A100D |
| --foreground | #F1F3E8 |
| --card | #111A15 |
| --card-foreground | #F1F3E8 |
| --popover | #17231C |
| --popover-foreground | #F1F3E8 |
| --primary | #D3ED77 |
| --primary-foreground | #172015 |
| --secondary | #1D2A22 |
| --secondary-foreground | #F1F3E8 |
| --muted | #17231C |
| --muted-foreground | #B4BFB3 |
| --accent | #173A30 |
| --accent-foreground | #A0E8CC |
| --destructive | #FF8178 |
| --destructive-foreground | #1C0B0A |
| --border | #26352C |
| --input | #3B4C40 |
| --ring | #D3ED77 |

Keep additional brand primitives for Emerald (#4BC8A2), Momentum lime (#D3ED77), and their low-emphasis surface/text pairs. Components should consume semantic roles rather than these raw values.
