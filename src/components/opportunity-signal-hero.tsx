type RoleCardProps = {
  className: string;
  title: string;
  location: string;
  skills: string[];
};

function RoleCard({ className, title, location, skills }: RoleCardProps) {
  return (
    <div className={className}>
      <div className="jp-role-card__top">
        <span className="jp-role-card__mark" aria-hidden="true">{title.slice(0, 1)}</span>
        <span className="jp-role-card__kind">Opportunity</span>
      </div>
      <strong>{title}</strong>
      <span className="jp-role-card__location">{location}</span>
      <div className="jp-role-card__skills">
        {skills.map((skill) => <span key={skill}>{skill}</span>)}
      </div>
    </div>
  );
}

/**
 * Decorative, CSS-driven illustration inspired by the 21st.dev crowd hero.
 * All example roles and match reasoning are explicitly illustrative.
 */
export function OpportunitySignalHero() {
  return (
    <div className="jp-opportunity-card">
      <div className="jp-opportunity-card__topline">
        <span className="jp-live-indicator"><span /> Opportunity stream</span>
        <span className="jp-illustrative-label">Illustrative preview</span>
      </div>

      <div className="jp-opportunity-stage" aria-hidden="true">
        <div className="jp-opportunity-stage__grid" />

        <div className="jp-role-field">
          <RoleCard
            className="jp-role-card jp-role-card--selected"
            title="Frontend Engineer"
            location="Remote · India"
            skills={["React", "TypeScript"]}
          />
          <RoleCard
            className="jp-role-card jp-role-card--second"
            title="Product Analyst"
            location="Bengaluru · Hybrid"
            skills={["SQL", "Research"]}
          />
          <RoleCard
            className="jp-role-card jp-role-card--third"
            title="Graduate Developer"
            location="Pune · On-site"
            skills={["JavaScript", "APIs"]}
          />
        </div>

        <div className="jp-signal-chip">
          <span className="jp-signal-chip__dot" />
          Profile fit signal
          <small>Skills · experience · preferences</small>
        </div>

        <svg className="jp-opportunity-arc" viewBox="0 0 560 420" fill="none" focusable="false">
          <path className="jp-opportunity-arc__base" d="M160 128 C276 128 294 258 438 290" />
          <path className="jp-opportunity-arc__pulse" d="M160 128 C276 128 294 258 438 290" />
          <circle className="jp-opportunity-arc__node" cx="160" cy="128" r="4" />
          <circle className="jp-opportunity-arc__node jp-opportunity-arc__node--end" cx="438" cy="290" r="5" />
        </svg>

        <div className="jp-match-insight">
          <span className="jp-match-insight__eyebrow">Why this role may fit</span>
          <strong>Frontend Engineer</strong>
          <p className="jp-type-line">Relevant overlap across React, TypeScript and your recent projects.</p>
          <span className="jp-match-insight__note">Illustrative match insight</span>
        </div>

        <div className="jp-review-preview">
          <div className="jp-review-preview__top">
            <span className="jp-review-preview__icon">✓</span>
            <span>Preparation complete</span>
          </div>
          <strong>Draft ready for your review</strong>
          <div className="jp-review-preview__documents">
            <span><i /> Resume draft</span>
            <span><i /> Cover letter draft</span>
          </div>
          <div className="jp-review-preview__footer">
            <span className="jp-review-preview__status" />
            Review before submitting
          </div>
        </div>

        <div className="jp-opportunity-orbit jp-opportunity-orbit--one" />
        <div className="jp-opportunity-orbit jp-opportunity-orbit--two" />
      </div>

      <div className="jp-opportunity-card__foot">
        <span>Discover</span><i /><span>Understand the match</span><i /><span>Prepare</span><i /><strong>Your review</strong>
      </div>
    </div>
  );
}
