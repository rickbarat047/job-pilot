import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  Check,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  LockKeyhole,
  MessageCircle,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Target,
} from "lucide-react";
import { MarketingNav } from "@/components/marketing-nav";
import { OpportunitySignalHero } from "@/components/opportunity-signal-hero";

const navLinks = [
  { label: "The product", href: "#product" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Capabilities", href: "#capabilities" },
  { label: "Trust", href: "#trust" },
  { label: "Android app", href: "/download/android" },
];

const trustItems = [
  { title: "Approval-first", body: "You review before anything is submitted." },
  { title: "CV-grounded", body: "Your real experience stays the source of truth." },
  { title: "You stay in control", body: "Edit, approve, skip or pause when you choose." },
];

const workflow = [
  {
    number: "01",
    title: "Build your profile",
    body: "Upload your CV and review the skills, experience and education JobPilot extracts.",
    marker: "Start with what is true",
  },
  {
    number: "02",
    title: "Discover opportunities",
    body: "Explore relevant vacancies and understand how each role compares with your profile.",
    marker: "Find the right direction",
  },
  {
    number: "03",
    title: "Prepare your materials",
    body: "Create tailored resume and cover-letter drafts for the role you want to pursue.",
    marker: "Make each application relevant",
  },
  {
    number: "04",
    title: "Review and track",
    body: "Edit, approve or skip each submission, then keep the next step visible.",
    marker: "You make the final call",
  },
];

const capabilityGroups = [
  {
    number: "01 / DISCOVER",
    title: "See the opportunities that make sense.",
    body: "Search across supported job categories and compare each vacancy with your skills, experience, education, location and preferences.",
    items: [
      { icon: Search, title: "Job discovery", body: "Explore vacancies across engineering, IT, business, support and operations." },
      { icon: Target, title: "Explainable matching", body: "Understand the profile signals behind a role match." },
    ],
  },
  {
    number: "02 / PREPARE",
    title: "Put your experience into the right words.",
    body: "Make every application specific without making your background sound like someone else's.",
    items: [
      { icon: FileText, title: "Resume customization", body: "Tailored, ATS-friendly resume drafts grounded in your CV." },
      { icon: FileCheck2, title: "Cover letters", body: "Role-specific letters built from your actual profile." },
    ],
  },
  {
    number: "03 / MANAGE",
    title: "Keep the whole search moving.",
    body: "Bring applications, preparation and follow-through into one place, with clear next steps.",
    items: [
      { icon: BookOpenText, title: "Interview and company prep", body: "Research briefs and role-specific interview practice." },
      { icon: MessageCircle, title: "Application follow-ups", body: "Polite, personal follow-up drafts when you need them." },
    ],
  },
];

const faqs = [
  {
    question: "Does JobPilot submit applications automatically?",
    answer: "No. JobPilot can prepare application materials, but a submission requires your review and approval. You remain the decision maker.",
  },
  {
    question: "How are job matches determined?",
    answer: "Match relevance is based on information in your profile, including skills, experience, education, location and preferences. A match is not a prediction of whether an employer will hire you.",
  },
  {
    question: "Will JobPilot invent skills or experience to improve my CV?",
    answer: "No. Resume, cover-letter and application drafts are grounded in the CV and profile information you provide. JobPilot does not invent qualifications or work history.",
  },
  {
    question: "Can I review and edit application materials?",
    answer: "Yes. Materials are prepared as drafts so you can review and make changes before deciding what to do next.",
  },
  {
    question: "Where can I download the Android app?",
    answer: "Use the Android download page for the current build and installation instructions. The page contains the available release details.",
  },
];

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="jp-eyebrow">{children}</p>;
}

export default function LandingPage() {
  return (
    <main id="main" className="marketing-theme min-h-dvh overflow-hidden">
      <MarketingNav links={navLinks} />

      <section className="jp-hero-section" aria-labelledby="hero-heading">
        <div className="jp-container jp-hero-grid">
          <div className="jp-hero-copy">
            <p className="jp-kicker">
              <span className="jp-kicker__spark"><Sparkles className="h-3.5 w-3.5" aria-hidden="true" /></span>
              A calmer way to move your career forward
            </p>
            <h1 id="hero-heading">
              Your next move.
              <span>Already in motion.</span>
            </h1>
            <p className="jp-hero-description">
              Find relevant opportunities, prepare thoughtful applications and manage your job search with an assistant that keeps you in control.
            </p>
            <div className="jp-hero-actions">
              <Link href="/register" className="jp-button jp-button--primary">
                Start your job search <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/download/android" className="jp-button jp-button--secondary">
                <Download className="h-4 w-4" aria-hidden="true" /> Get the Android app
              </Link>
            </div>
            <div className="jp-hero-footnote">
              <span><CheckCircle2 aria-hidden="true" /> No fabricated experience</span>
              <span><CheckCircle2 aria-hidden="true" /> Your approval comes first</span>
            </div>
          </div>

          <div className="jp-hero-visual">
            <OpportunitySignalHero />
          </div>
        </div>
        <div className="jp-hero-bottomline" aria-hidden="true">
          <span>Find clarity in the search</span><ArrowDownRight className="h-4 w-4" /><span>Keep your next step moving</span>
        </div>
      </section>

      <section id="principles" className="jp-trust-strip" aria-label="JobPilot principles">
        <div className="jp-container jp-trust-grid">
          {trustItems.map((item, index) => (
            <div className="jp-trust-item" key={item.title}>
              <span className="jp-trust-index">0{index + 1}</span>
              <div>
                <strong>{item.title}</strong>
                <p>{item.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section id="product" className="jp-product-section">
        <div className="jp-container jp-product-grid">
          <div className="jp-section-copy">
            <SectionLabel>The product</SectionLabel>
            <h2>A clearer view of your next move.</h2>
            <p>
              Job searching gets messy when every role, document and follow-up lives somewhere different. JobPilot brings the important parts into one considered workflow.
            </p>
            <Link href="/register" className="jp-text-link">
              Explore JobPilot <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <div className="jp-product-points">
              <span><Check aria-hidden="true" /> Roles matched to your profile</span>
              <span><Check aria-hidden="true" /> Drafts prepared for each opportunity</span>
              <span><Check aria-hidden="true" /> Clear review and approval point</span>
            </div>
          </div>

          <div className="jp-workspace-preview">
            <div className="jp-workspace-preview__header">
              <div className="jp-window-dots" aria-hidden="true"><i /><i /><i /></div>
              <span>JOBPILOT WORKSPACE</span>
              <span className="jp-preview-tag">Illustrative preview</span>
            </div>
            <div className="jp-workspace-preview__body">
              <div className="jp-workspace-sidebar" aria-hidden="true">
                <span className="jp-sidebar-logo">J</span>
                <i className="is-active" /><i /><i /><i /><i />
              </div>
              <div className="jp-workspace-content">
                <div className="jp-workspace-title">
                  <div><span className="jp-overline">YOUR OPPORTUNITIES</span><strong>A focused shortlist.</strong></div>
                  <span className="jp-soft-pill">Profile-led</span>
                </div>
                <div className="jp-opportunity-row jp-opportunity-row--featured">
                  <span className="jp-company-monogram">F</span>
                  <div className="jp-opportunity-row__main">
                    <strong>Frontend Engineer</strong>
                    <span>Illustrative role · Remote, India</span>
                    <div className="jp-tag-row"><i>React</i><i>TypeScript</i><i>Product UI</i></div>
                  </div>
                  <span className="jp-fit-label">Relevant</span>
                </div>
                <div className="jp-opportunity-row">
                  <span className="jp-company-monogram jp-company-monogram--muted">P</span>
                  <div className="jp-opportunity-row__main">
                    <strong>Product Analyst</strong>
                    <span>Illustrative role · Bengaluru</span>
                    <div className="jp-tag-row"><i>SQL</i><i>Research</i></div>
                  </div>
                  <span className="jp-fit-label jp-fit-label--muted">Review</span>
                </div>
                <div className="jp-workspace-divider" />
                <div className="jp-prep-row">
                  <div className="jp-prep-row__icon"><FileText aria-hidden="true" /></div>
                  <div><strong>Application materials</strong><span>Drafts prepared for your review</span></div>
                  <span className="jp-prep-check"><Check aria-hidden="true" /></span>
                </div>
                <div className="jp-workspace-note">
                  <ShieldCheck aria-hidden="true" />
                  <span>Nothing is submitted until you approve it.</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="jp-momentum-section">
        <div className="jp-container">
          <div className="jp-section-heading">
            <div>
              <SectionLabel>The Momentum Line</SectionLabel>
              <h2>From profile to next step.</h2>
            </div>
            <p>One connected process. Four clear stages. You decide what happens at every step.</p>
          </div>

          <ol className="jp-momentum-list">
            {workflow.map((step, index) => (
              <li className="jp-momentum-step" key={step.number}>
                <div className="jp-momentum-marker">
                  <span>{step.number}</span>
                  {index < workflow.length - 1 ? <i aria-hidden="true" /> : null}
                </div>
                <div className="jp-momentum-copy">
                  <span className="jp-momentum-note">{step.marker}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="capabilities" className="jp-capabilities-section">
        <div className="jp-container">
          <div className="jp-section-heading jp-section-heading--capabilities">
            <div>
              <SectionLabel>Built around the work</SectionLabel>
              <h2>Less juggling.<br /><span>More forward motion.</span></h2>
            </div>
            <p>Useful tools for the full job-search journey, without pretending the process is effortless or guaranteed.</p>
          </div>

          <div className="jp-capability-groups">
            {capabilityGroups.map((group) => (
              <article className="jp-capability-group" key={group.number}>
                <span className="jp-capability-number">{group.number}</span>
                <h3>{group.title}</h3>
                <p className="jp-capability-description">{group.body}</p>
                <div className="jp-capability-items">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div className="jp-capability-item" key={item.title}>
                        <span className="jp-capability-icon"><Icon aria-hidden="true" /></span>
                        <div><strong>{item.title}</strong><p>{item.body}</p></div>
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="trust" className="jp-approval-section">
        <div className="jp-container jp-approval-grid">
          <div className="jp-approval-copy">
            <SectionLabel>Your career. Your call.</SectionLabel>
            <h2>Your approval is the last word. <span>Every time.</span></h2>
            <p>
              JobPilot helps with the preparation, not the decision. Your resume and application drafts stay grounded in your real background, and you choose what gets sent.
            </p>
            <Link href="/privacy" className="jp-text-link">
              How we handle your data <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="jp-approval-flow">
            <div className="jp-approval-flow__step">
              <span className="jp-approval-flow__icon"><FileText aria-hidden="true" /></span>
              <div><span>STEP 01</span><strong>Draft prepared</strong><p>Resume and cover letter ready to check</p></div>
              <span className="jp-approval-flow__state">Prepared</span>
            </div>
            <div className="jp-approval-flow__connector"><i /></div>
            <div className="jp-approval-flow__step">
              <span className="jp-approval-flow__icon"><LockKeyhole aria-hidden="true" /></span>
              <div><span>STEP 02</span><strong>You review</strong><p>Edit, approve or skip the application</p></div>
              <span className="jp-approval-flow__state jp-approval-flow__state--active">Your choice</span>
            </div>
            <div className="jp-approval-flow__connector"><i /></div>
            <div className="jp-approval-flow__step jp-approval-flow__step--final">
              <span className="jp-approval-flow__icon"><ShieldCheck aria-hidden="true" /></span>
              <div><span>STEP 03</span><strong>Only then, submit</strong><p>Nothing goes out without your approval</p></div>
              <span className="jp-approval-flow__state">User-approved</span>
            </div>
            <div className="jp-approval-flow__caption"><span /> You stay in control, from draft to decision.</div>
          </div>
        </div>
      </section>

      <section className="jp-android-section">
        <div className="jp-container">
          <div className="jp-android-panel">
            <div className="jp-android-icon"><Smartphone aria-hidden="true" /></div>
            <div className="jp-android-copy">
              <SectionLabel>Take JobPilot with you</SectionLabel>
              <h2>Your job search, a little closer.</h2>
              <p>Get the current Android build and follow the installation steps on the official download page.</p>
            </div>
            <Link href="/download/android" className="jp-button jp-button--primary">
              Download for Android <Download className="h-4 w-4" aria-hidden="true" />
            </Link>
            <span className="jp-android-orbit jp-android-orbit--one" aria-hidden="true" />
            <span className="jp-android-orbit jp-android-orbit--two" aria-hidden="true" />
          </div>
        </div>
      </section>

      <section className="jp-faq-section">
        <div className="jp-container jp-faq-grid">
          <div className="jp-section-copy">
            <SectionLabel>Good to know</SectionLabel>
            <h2>Clear answers before you begin.</h2>
            <p>What JobPilot does, what it does not do, and where the final decision stays.</p>
          </div>
          <div className="jp-faq-list">
            {faqs.map((faq) => (
              <details className="jp-faq-item" key={faq.question}>
                <summary>{faq.question}<span aria-hidden="true">+</span></summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="jp-final-section">
        <div className="jp-container">
          <div className="jp-final-panel">
            <SectionLabel>Make your next move</SectionLabel>
            <h2>A better job search starts with a clearer next step.</h2>
            <p>Start with your real CV. Explore relevant roles. Keep every application under your control.</p>
            <div className="jp-final-actions">
              <Link href="/register" className="jp-button jp-button--primary">
                Start your job search <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/login" className="jp-button jp-button--quiet">Sign in</Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="jp-footer">
        <div className="jp-container jp-footer-top">
          <Link href="/" className="jp-footer-brand" aria-label="JobPilot AI home">
            <span>J</span><strong>JobPilot AI</strong>
          </Link>
          <p>Career momentum, with you in control.</p>
          <nav aria-label="Footer">
            <Link href="/login">Sign in</Link>
            <Link href="/register">Get started</Link>
            <Link href="/download/android">Android app</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </nav>
        </div>
        <div className="jp-container jp-footer-bottom">
          <span>© {new Date().getFullYear()} JobPilot AI</span>
          <span>Built around your next move.</span>
        </div>
      </footer>
    </main>
  );
}
