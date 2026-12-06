# JobPilot — Public Website Redesign Specification

**Project:** JP-044  
**Status:** Proposed build specification; not yet implemented  
**Design system:** Momentum Design System v2  
**Priority:** Public website first  
**Theme:** Dark-first · Premium but approachable

## 1. Objective

Redesign the public JobPilot website so that the first impression is distinctive, trustworthy and product-led. It must feel like a career-momentum workspace rather than a generic AI landing page.

The redesign should make a visitor understand, within a short scan:

1. What JobPilot helps them do.
2. How its workflow moves from discovery to application preparation and tracking.
3. Why its AI behaviour is trustworthy and where the user stays in control.
4. What action to take next, including how to get the Android app.

The website must support the next stage of work: a consistent redesign of the authenticated application. Its brand primitives, typography, spacing, interaction and motion should be reusable.

## 2. Current product baseline

The existing homepage is implemented in src/app/page.tsx and currently includes:

- A sticky marketing navigation with Product, How it works, Features, Android download and Privacy links.
- The headline “Your next opportunity. Already in motion.”
- Registration, Android download and “Explore how it works” actions.
- A stack of illustrative product-preview panels for job discovery, application tracking and resume readiness.
- A trust section focused on approval-first applications, CV-true matching and user control.
- A four-step process timeline.
- A capabilities grid covering job discovery, matching, resume customization, cover letters, application management, interview preparation, company research and follow-up assistance.
- A privacy/user-control section, final registration CTA and footer.

The product already has public /privacy and /terms routes and a working /download/android page. Preserve these routes and their real behaviour.

The application functionality is outside this milestone. Current product copy and claims must remain grounded in implemented capabilities and the existing privacy/terms language.

## 3. Scope and non-goals

### In scope

- Public homepage at /
- Public marketing navigation and footer
- Homepage product-preview composition and supporting sections
- Public theme default and theme-selection affordance, using the v2 dark-first system
- Visual consistency of /privacy and /terms
- Responsive behaviour, accessibility and performance of the public website
- Working registration, sign-in and Android download links

### Not in scope

- Dashboard, jobs, applications, CV builder, automation, interviews, profile, settings or admin page redesign
- Authentication or onboarding logic
- API routes, database schema, migrations or RLS
- Job discovery, matching calculations or generated application content
- Android APK, release manifest, asset links or download-host configuration
- New product capabilities, pricing, testimonials, partner logos or performance claims that are not verified

Do not modify backend or database code as part of the website redesign.

## 4. Brand and visual direction

Apply the Momentum Design System v2:

- Deep pine-charcoal surfaces as the default visual environment.
- Warm ivory editorial display headlines.
- Inter for all interface and body typography.
- Emerald for links, active states and supporting emphasis.
- Restrained lime for the primary action and the Momentum Line's active node.
- Strong borders and surface layering instead of large shadows or glows.
- The Momentum Line as a selective visual signature, not a repeated decoration.

The website should be premium but approachable. It should not feel like a gaming interface, crypto dashboard, enterprise stock template or neon AI demo.

## 5. Information architecture

### Desktop navigation

Left: JobPilot wordmark.

Centre: Product, How it works, Your control.

Right: Android app, Sign in, Get started, and a compact theme control.

“Get started” is the dominant navigation action. “Download Android app” remains visibly discoverable and must never be hidden behind a menu on desktop.

### Mobile navigation

- Wordmark and accessible menu trigger.
- The open menu contains the same destinations as desktop.
- Keep “Get started” and “Download Android app” as clear actions in the mobile menu.
- Close the menu after navigation and when Escape is pressed.
- Keep focus visible and ensure the menu does not trap users outside its open state.

### Footer

Use grouped links rather than one long unstructured row:

- Product: Product overview, How it works, Android app.
- Account: Sign in, Get started.
- Trust: Privacy policy, Terms of service.
- Brand: JobPilot wordmark and a concise positioning line.

All existing routes must continue to resolve. Do not add placeholder links.

## 6. Homepage section specification

### Section 1 — Header

A quiet, sticky header on the dark canvas. On scroll, introduce a subtle surface tint, backdrop treatment and border. Avoid a heavy opaque bar at the top of the page.

The header should be compact and stable. Do not make navigation compete visually with the hero.

### Section 2 — Hero: reference-led animated “opportunity crowd”

**Primary interaction reference:** [Cold Email Crowd Hero by floo.design on 21st.dev](https://21st.dev/?preview=%2F%40floodesign%2Fcomponents%2Fcold-email-crowd-hero)  
**Reference component page:** https://docs.21st.dev/%40floodesign/components/cold-email-crowd-hero

Use the reference's animated storytelling pattern as the centrepiece of JobPilot's homepage. This is not a request to build a cold-email product or copy its sales/outreach semantics. Translate the sequence into JobPilot's real career workflow.

The reference describes a crowd moving past, one subject being singled out by a signal, an AI-generated first line typing in, an animated arc carrying a message, and a response returning. For JobPilot, reinterpret those beats as follows:

| Reference beat | JobPilot interpretation |
|---|---|
| Moving crowd | A stream of opportunity cards representing roles moving through the discovery space |
| Buying signal highlights one person | A profile-fit signal highlights one role because its skills, experience, education, location or preferences align |
| AI first line types itself | A short, explicitly illustrative match explanation types in, showing why the opportunity is relevant |
| Email flies along a glowing arc | The selected opportunity travels along the Momentum Line into a preparation/review panel |
| Reply comes back | The sequence resolves at “Draft ready for your review” — never a fake employer response or an automatic submission |

#### Hero copy and actions

- Eyebrow: a factual statement about JobPilot as an AI career workspace for job seekers in India.
- Headline: “Your next opportunity. Already in motion.”
- Supporting copy: explain that JobPilot discovers relevant roles, helps prepare tailored materials and keeps the user in control.
- Primary action: “Start your job search” → /register.
- Secondary action: “See how it works” → #how-it-works.
- Android action: “Download Android app” → /download/android. Keep it discoverable in the first viewport or immediately below the primary actions.
- Trust microcopy: approval-first, CV-true and user-controlled.

#### Motion storyboard

1. **Opportunity field:** a small, composed crowd of role cards flows horizontally or diagonally through a deep pine-charcoal hero scene. Use layered depth, restrained movement and clear visual hierarchy. The role cards are the crowd; do not create a busy wall of tiny unreadable content.
2. **Signal:** one opportunity slows and becomes the focal role. A restrained emerald/lime signal ring or scan marker identifies it. The effect should communicate relevance, not surveillance or urgency.
3. **Match insight:** an inset panel appears beside the selected role. A concise match explanation types in, with a small “Illustrative match insight” label. Use factual dimensions such as skills, experience, education and location. Never show invented numeric match percentages or made-up claims as if they were live product results.
4. **Preparation arc:** the selected role follows a luminous but restrained curved path along the Momentum Line into a “Prepare application” or “Your review” panel.
5. **User control resolution:** the final state shows “Draft ready for your review”, with truthful document chips such as “Resume draft” and “Cover letter draft”, followed by a visible “Review before submitting” cue. The animation must stop here. Do not animate an email being sent, an employer reply, an interview offer or an application being submitted without explicit user approval.

The animation is a product story, not a live-data claim. Keep all role names, employers, copy and sample details labelled as illustrative unless drawn from real, approved public product data.

#### Composition and art direction

- Desktop: an editorial headline and CTAs sit in a clear left column; the animated opportunity crowd occupies the right or lower-right area and can gently overlap the visual grid without overlapping essential text.
- Wide desktop: the animation may use the full hero width below the nav, with headline/CTA anchored over a calm left-side negative-space zone.
- Mobile: headline and actions appear first. The animation becomes a compact, simplified sequence underneath; no tiny cards, horizontal page overflow or essential content hidden behind the animation.
- Background: own the dark canvas with the v2 pine-charcoal surfaces. Use emerald for active signals and lime only for the key highlighted role/action. No purple AI glow or large neon gradient.
- Add subtle grain/grid/depth only when it improves legibility. Avoid decorative 3D models and remote media dependencies.
- Keep the real product screenshot/showcase lower on the page as the next proof point. The animated hero should create interest; the product showcase should establish credibility.

#### Motion and accessibility

- Aim for a composed 6–9 second loop with a deliberate start, signal, typed insight, transfer and review-ready end state. The loop may reset only after a calm hold; it must not feel frantic.
- Use the motion package for React only if the implementation needs it and the dependency is approved; avoid introducing a second animation system.
- Prefer transforms and opacity. Avoid continuous layout/reflow animation and expensive canvas/WebGL unless a measured need exists.
- Respect prefers-reduced-motion: render the same complete story as a static composition with all important labels visible.
- Provide a useful static fallback while animation code loads or fails. Do not hide the hero text or product story until JavaScript executes.
- Ensure the animation does not take pointer, keyboard or screen-reader focus. Decorative crowd elements should be hidden from assistive technology; meaningful actions and explanatory copy remain semantic HTML.
- Keep the hero CTA links independent of the animated scene and fully usable at all widths.

#### Source and implementation note

The 21st.dev listing identifies this component as React/Tailwind, using the motion dependency, and lists an MIT licence. Its listing says the component source is available through a free account. The exact source code has not been inspected as part of this specification. Before using that source directly, retrieve it from the component page, inspect its files/dependencies and review how it handles accessibility, reduced motion, responsive layout and external assets. Otherwise, recreate the described interaction in JobPilot's own components and design tokens. Do not paste a third-party component into production without reviewing its source and build compatibility.

### Section 3 — Trust strip

A compact horizontal reassurance row immediately after the hero. Use three items:

- Approval-first: a submission needs user review and approval.
- CV-true: generated materials remain grounded in the user's supplied experience.
- User-controlled: users can review and manage actions.

This is not a customer-logo strip or social-proof section. Do not invent customer counts, employer logos, testimonials or ratings.

### Section 4 — Product showcase: “A clearer view of your next move.”

Replace the current three small stacked demo panels with one substantial product-led composition.

Recommended composition:
- One large discovery/workspace screenshot or carefully composed interface preview.
- One secondary inset showing match reasoning or application readiness.
- A small sequence indicator showing where the user is in the workflow.
- Concise annotations that explain actual product value, not decorative labels.

Use a real screenshot from a representative JobPilot build wherever possible. If no current approved screenshot is available, compose a faithful preview from the existing UI patterns and label it “Illustrative preview”. Any sample roles, organisations, match scores or activity must be obviously demo data and must not be represented as real customer outcomes.

The preview should demonstrate:
- Opportunity discovery.
- Why a role may match a profile (skills, experience, education, location and preferences).
- Preparation of tailored materials.
- The user's review/approval point.

Do not claim a match score predicts hiring likelihood.

### Section 5 — The Momentum Line: “From profile to next step.”

Use the signature path motif to explain the actual workflow in four clear stages:

1. **Build your profile** — upload a CV and review extracted skills, experience and education.
2. **Discover opportunities** — explore vacancies and compare them with the supplied profile.
3. **Prepare your materials** — create tailored resume and cover-letter drafts grounded in the user's information.
4. **Review and track** — edit, approve or skip submissions, then manage the application journey.

Desktop: a connected horizontal line with four numbered nodes and short descriptions.

Mobile: a vertical path with the line and nodes aligned to the left; ensure it remains readable without excessive scrolling.

The active node may use lime. Completed/neutral nodes use emerald or border tokens. This is explanatory storytelling, not a fake live progress indicator.

### Section 6 — Capabilities: outcome-led feature groups

Avoid eight identical icon cards. Group features into three or four larger editorial panels, each with a concise statement and a product UI crop.

Recommended groups:

**Discover**
- AI job discovery across the supported job categories.
- Explainable career matching based on the candidate profile.

**Prepare**
- Resume customization grounded in the user's CV.
- Role-specific cover letters and recruiter notes.

**Manage**
- Application status, documents and next steps in one place.
- Interview preparation, company research and follow-up drafts.

The wording must remain consistent with the capabilities already described on the current site. Do not introduce unsupported claims such as guaranteed ATS pass rates, automatic employer outreach or guaranteed job placement.

### Section 7 — Trust and user control: “Your approval is the last word.”

This is a signature trust section, not a generic privacy card grid.

Use a strong editorial headline and a two-column layout:
- Left: short explanation of the approval-first model and honest CV-based generation.
- Right: a clear sequence or interface visual showing “Draft prepared → You review → You approve” with explicit user ownership.

Include a link to /privacy. Keep statements precise:
- Nothing is submitted until the user reviews and approves that specific submission.
- Materials are grounded in the supplied CV/profile.
- Users can manage their profile, documents and application activity.

Do not say that data is “never shared” or “fully secure” unless the legal and technical basis supports that exact claim.

### Section 8 — Android app feature panel

Promote the existing Android app as another way to use JobPilot.

- Show a real device screenshot if one is available and current.
- Otherwise use a clear app preview with no invented screens or unsupported mobile features.
- CTA: “Download JobPilot for Android” → /download/android.
- Keep version/install details on the download page rather than hardcoding them into the homepage.
- Never imply that the Android app is available through an app store unless that is verified.

### Section 9 — FAQ

Add a short, useful FAQ based only on product behaviour and existing policy language. Suggested topics:

- Does JobPilot submit applications automatically?
- How are match scores determined?
- Does JobPilot invent skills or experience?
- Can I review and edit application materials?
- Where can I download the Android app?

Answers must match the current product behaviour and legal pages. Use an accessible disclosure/accordion pattern with keyboard support.

### Section 10 — Final CTA

Return to the career-momentum idea with a confident, concise closing headline and two actions:
- Primary: Start your job search → /register.
- Secondary: Sign in → /login.

Avoid urgency gimmicks, fake countdowns or scarcity copy.

### Section 11 — Footer

A structured, quiet footer with the grouped destinations listed in the information architecture. Include the Android download link and legal routes. Ensure the footer has enough contrast and is usable on small screens.

## 7. Supporting public pages

### Privacy

Restyle /privacy to use the same header/wordmark, dark surface system, typography, content width and footer. Preserve the existing policy wording unless a separate legal review authorises changes. Do not silently rewrite legal claims for marketing tone.

### Terms

Restyle /terms using the same patterns. Preserve the current terms text. Keep the “no guarantees of employment” explanation clear and readable.

### Android download

Keep /download/android functionally unchanged in this milestone. It already contains release verification and the live download link. Visual alignment with the brand may be scheduled after the homepage, but do not alter the APK or release logic.

## 8. Component and implementation guidance

Use existing project conventions and dependencies. Do not add a component library or animation library for visual polish.

Potential component boundaries:
- MarketingNav — desktop/mobile links, theme affordance and scroll treatment.
- MarketingHero — headline, copy, CTAs and product preview.
- ProductPreview — screenshot frame and labelled annotations.
- TrustStrip — three short trust principles.
- MomentumTimeline — four-stage workflow with responsive orientation.
- CapabilityFeature — reusable editorial feature panel, not a generic repeated card.
- ApprovalFlow — draft/review/approve explanation.
- AndroidPromo — download route CTA and device visual.
- FAQ — native accessible disclosure pattern.
- MarketingFooter — grouped public links.

Component boundaries are suggestions, not a requirement to create one component per section. Prefer simple server-rendered components; use client components only where interaction requires them.

Keep the current Reveal implementation's progressive-enhancement guarantees if reveals are retained: content must remain visible when JavaScript fails or reduced motion is enabled. Avoid hydration-dependent hidden content.

### Token rollout boundary

The theme provider currently defaults to light, and the authenticated app shares global semantic tokens with the website. Do not change global tokens in a way that leaves authenticated pages visually half-migrated.

Recommended website-first implementation:
1. Introduce the v2 brand primitives and semantic aliases.
2. Scope the first visual rollout to the marketing shell and public pages.
3. Set the public experience to dark by default while preserving a deliberate theme control/persisted preference.
4. Keep authenticated layout/component styling outside this milestone; map it to the same tokens during the subsequent app redesign.
5. Avoid duplicating colour values in individual sections or introducing a second inconsistent palette.

## 9. Responsive behaviour

Test at minimum:
- Mobile: 320, 360, 375, 390 and 414px.
- Small tablet: 640 and 768px.
- Desktop: 1024, 1280, 1440 and 1920px.

Rules:
- No horizontal overflow at any tested viewport.
- Hero CTAs stack on narrow screens and wrap cleanly at tablet widths.
- Product screenshots preserve legibility; crop only non-essential chrome.
- Momentum Line switches to a vertical composition on mobile.
- Navigation remains reachable without hover.
- Buttons and menu items meet touch-target guidance.
- Body copy remains comfortably readable without overly long line lengths.

## 10. Accessibility

- Meet WCAG 2.2 AA colour contrast.
- Use one H1; keep heading levels logical.
- Use semantic nav, main, section, ordered list and footer landmarks.
- Provide alt text for meaningful screenshots; decorative images use empty alt text.
- Theme control has a clear accessible name and current state.
- Mobile navigation supports keyboard, Escape and focus visibility.
- FAQ disclosure controls expose expanded/collapsed state.
- All links and buttons have visible focus states.
- Respect prefers-reduced-motion.
- Do not make essential copy appear only on hover or inside animations.

## 11. Performance and technical constraints

- Keep the homepage predominantly server-rendered.
- Avoid adding runtime dependencies.
- Use optimised responsive images and explicit dimensions/aspect ratios to prevent layout shifts.
- Lazy-load below-the-fold imagery; keep hero assets eager only when they are actually visible.
- Avoid autoplay video, heavy background canvases, parallax and continuous animation.
- Preserve the existing viewport guard, overflow safeguards and mobile input sizing.
- Preserve SEO metadata, canonical URL, Open Graph data, sitemap and robots behaviour.
- Preserve working internal links and the Android download path.
- No changes to auth, database, APIs, release assets or Vercel environment variables.

## 12. Implementation sequence

### W0 — Freeze the visual contract
- Confirm the target tokens and component states in this document.
- Inventory current homepage assets and identify which are real product screenshots versus illustrative previews.
- Capture baseline screenshots before changing code.
- Record current route/link behaviour.

### W1 — Brand primitives and public shell
- Add v2 semantic brand tokens.
- Scope the v2 theme to the marketing experience.
- Update the marketing navigation, mobile menu and footer.
- Make dark the public default and retain an accessible theme preference.

### W2 — Hero and product showcase
- Replace the stacked miniature preview with the integrated product composition.
- Implement the responsive hero and primary actions.
- Keep the Android download CTA visible and working.

### W3 — Storytelling sections
- Implement Trust Strip, Momentum Line, outcome-led capabilities and approval-first section.
- Use real UI captures or explicitly labelled illustrative previews.
- Avoid unsupported social proof.

### W4 — Android, FAQ and legal pages
- Add the Android promo, FAQ and final CTA.
- Align privacy and terms layouts without altering legal meaning.
- Verify all navigation and footer links.

### W5 — Visual and functional QA
- Run route, viewport, accessibility, theme and performance checks.
- Compare screenshots at phone, tablet and desktop sizes.
- Fix all regressions before opening a production PR.

## 13. Acceptance criteria

The website redesign is complete only when all of the following are true:

### Brand and design
- The result visibly expresses the selected dark Momentum × Editorial direction.
- The lime accent is restrained and the emerald remains the supporting interactive colour.
- The Momentum Line appears as a purposeful, repeatable brand motif.
- Typography hierarchy is clear and legible.
- The homepage uses a strong product-led composition rather than a collection of generic repeated cards.

### Content and trust
- Every product claim maps to an existing capability or documented policy.
- Illustrative UI is explicitly labelled.
- No fabricated testimonials, customer logos, job outcomes or performance numbers are introduced.
- Approval-first behaviour and CV-true generation are easy to understand.
- No claim implies guaranteed employment or automatic submission without approval.

### Functionality
- Registration, sign-in, Android download, privacy and terms links work.
- Desktop and mobile navigation work with pointer, keyboard and touch.
- Theme selection works without hydration flashes or unreadable transitions.
- FAQ disclosure state is accessible and usable.
- No backend, auth or database behaviour is changed.

### Quality
- No horizontal overflow at 320–1920px.
- No critical console errors or failed first-party requests.
- Keyboard focus is visible on every interactive element.
- Reduced-motion mode remains usable.
- Contrast meets WCAG 2.2 AA.
- Hero and below-the-fold imagery do not cause layout shift.
- Typecheck, lint, unit tests and production build pass.
- Production deployment is verified before the change is called complete.

## 14. Handoff to the application redesign

After the public website is approved and validated, apply the same system to the authenticated app in a separate implementation milestone.

The app redesign should begin with the shared shell and dashboard, then proceed through job discovery, job detail, applications, CV builder, automation, interviews, company research, profile and settings. It must preserve real data flows, statuses, approvals and navigation. The public website milestone must not pre-empt or partially implement those page redesigns.
