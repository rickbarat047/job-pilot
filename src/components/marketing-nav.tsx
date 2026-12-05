"use client";

import { useEffect, useState } from "react";

type MarketingLink = { label: string; href: string };

/** Responsive sticky navigation for the public marketing site. */
export function MarketingNav({ links }: { links: MarketingLink[] }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const closeMenu = () => setOpen(false);

  return (
    <header className={scrolled ? "jp-marketing-nav is-scrolled" : "jp-marketing-nav"}>
      <div className="jp-marketing-nav__inner">
        <a href="#main" className="jp-brand" aria-label="JobPilot AI home" onClick={closeMenu}>
          <span className="jp-brand__mark" aria-hidden="true">J</span>
          <span className="jp-brand__name">JobPilot AI</span>
        </a>

        <nav className="jp-nav-links" aria-label="Primary navigation">
          {links.map((link) => (
            <a key={link.href} href={link.href}>{link.label}</a>
          ))}
        </nav>

        <div className="jp-nav-actions">
          <a href="/login" className="jp-nav-signin">Sign in</a>
          <a href="/register" className="jp-nav-cta">Get started</a>
          <button
            type="button"
            className="jp-nav-menu-button"
            aria-expanded={open}
            aria-controls="jobpilot-mobile-nav"
            aria-label={open ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setOpen((value) => !value)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              {open ? <path d="M18 6 6 18M6 6l12 12" /> : <path d="M3 6h18M3 12h18M3 18h18" />}
            </svg>
          </button>
        </div>
      </div>

      {open ? (
        <nav id="jobpilot-mobile-nav" className="jp-mobile-nav" aria-label="Mobile navigation">
          {links.map((link) => (
            <a key={link.href} href={link.href} onClick={closeMenu}>{link.label}</a>
          ))}
          <a href="/login" onClick={closeMenu}>Sign in</a>
          <a href="/register" className="jp-mobile-nav__cta" onClick={closeMenu}>Get started</a>
        </nav>
      ) : null}
    </header>
  );
}
