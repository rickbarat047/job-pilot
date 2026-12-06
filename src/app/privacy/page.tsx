import Link from "next/link";
import { MarketingNav } from "@/components/marketing-nav";

export const metadata = { title: "Privacy policy — JobPilot AI" };

const navLinks = [
  { label: "Home", href: "/#main" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Android app", href: "/download/android" },
];

const sections = [
  {
    title: "What we store",
    body: [
      "Your account details (name and email), the CV and documents you upload, your career profile, and the job matches, applications and activity generated as you use the product.",
      "Passwords are stored only as salted hashes and can never be read by us.",
    ],
  },
  {
    title: "How your data is used",
    body: [
      "To match you with real vacancies, prepare tailored resumes and cover letters, and manage your applications.",
      "We never sell your personal data, and we do not send unsolicited bulk outreach on your behalf.",
    ],
  },
  {
    title: "Approval-first by default",
    body: [
      "Nothing is submitted to an employer until you review and approve that specific submission.",
      "Automation actions are always shown as \"prepared\" or \"submitted\" — you can verify the real status at any time.",
    ],
  },
  {
    title: "No fabricated qualifications",
    body: [
      "JobPilot builds resumes, cover letters and application answers strictly from information in your real CV and profile.",
      "It does not invent work history, degrees, certifications, projects or skills you do not have.",
    ],
  },
  {
    title: "Your controls",
    body: [
      "You can update your profile, upload or replace your CV, pause or stop automation, and manage every application yourself.",
      "You can delete your account and associated data from Settings, or follow the account deletion instructions below.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <main id="main" className="marketing-theme jp-legal-page">
      <MarketingNav links={navLinks} />
      <article className="jp-legal-content">
        <Link href="/" className="jp-legal-back">← Back to home</Link>
        <p className="jp-eyebrow" style={{ marginTop: 35 }}>Privacy & data</p>
        <h1>Privacy policy</h1>
        <p className="jp-legal-intro">Plain language, because your data deserves it.</p>
        <div className="jp-legal-sections">
          {sections.map((section) => (
            <section key={section.title}>
              <h2>{section.title}</h2>
              {section.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </section>
          ))}
        </div>
        <p className="jp-legal-intro" style={{ marginTop: 24 }}>
          Need to delete your account? Follow the <Link href="/account-deletion" style={{ textDecoration: "underline" }}>account deletion instructions</Link>.
        </p>
      </article>
      <footer className="jp-footer">
        <div className="jp-container jp-footer-top">
          <Link href="/" className="jp-footer-brand" aria-label="JobPilot AI home"><span>J</span><strong>JobPilot AI</strong></Link>
          <p>Career momentum, with you in control.</p>
          <nav aria-label="Footer">
            <Link href="/download/android">Android app</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </footer>
    </main>
  );
}
