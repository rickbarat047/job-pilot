"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowRight, ArrowUpRight, Check } from "lucide-react";

const ASSET_ROOT =
  "https://wbarljqnwyapytycfglm.supabase.co/storage/v1/object/public/canvas_assets/c5b084d7-d978-4942-8775-19c92226e9c1";

const PEOPLE = [
  "381d6479-f5b5-49ca-82f3-474c87c62996",
  "9df39fca-20db-4273-bf7e-488d04a13321",
  "3c8ee64a-67b3-4a2c-84d5-c665c725e7c5",
  "3ccafa92-f479-4885-a6fb-0af92993b7f6",
  "735686b6-9bd5-4ab1-9fe6-59c50b5e2eb0",
  "3f775475-8920-4f55-b7c1-16bf192a0b1f",
  "b56ceaf5-7fb3-40a2-bb1a-d41c547c71ca",
  "4bd0452d-b321-4488-b57a-0c52dc73ceb1",
  "5d3553c5-a46f-4238-bcb5-02ff60b0f907",
  "6669baf9-e6d8-476b-abd4-e3d52517aee8",
  "2a2fffcb-9e4e-4610-a2ec-c2c334e29001",
  "742a5c0b-c77f-4ab3-96eb-dbca387f5ff8",
  "da0b3073-d6fd-46d2-a1f6-747fbfedf2b1",
  "d9738cd5-9685-47c4-9eab-e004c4d83776",
  "706557e0-8408-4b07-bcab-2968cf4c493e",
  "45a054f3-181d-4746-983d-12be5078e2f0",
  "38ab3806-883c-4868-9198-a1db96941d06",
  "6a165ed6-e6e5-4695-9aff-bd2cd51c4b1e",
  "c5d7e55b-3899-4297-8632-a5f6a186ac05",
  "25b3470e-e046-42f5-9b36-591d37e72d28",
].map((id) => ASSET_ROOT + "/" + id + ".svg");

type Opportunity = {
  role: string;
  location: string;
  tag: string;
  skills: string;
  insight: string;
};

const OPPORTUNITIES: Opportunity[] = [
  {
    role: "Frontend Engineer",
    location: "Remote · India",
    tag: "Profile fit",
    skills: "React · TypeScript",
    insight: "Your React and TypeScript projects overlap with this role's core skills.",
  },
  {
    role: "Data Analyst",
    location: "Kolkata · Hybrid",
    tag: "Relevant role",
    skills: "SQL · Python",
    insight: "Your SQL and Python experience is relevant to the work described here.",
  },
  {
    role: "Product Support Engineer",
    location: "Remote · India",
    tag: "Profile fit",
    skills: "APIs · Troubleshooting",
    insight: "Your API and troubleshooting experience maps to this role's requirements.",
  },
  {
    role: "QA Engineer",
    location: "Bengaluru · Hybrid",
    tag: "Relevant role",
    skills: "Testing · Automation",
    insight: "Your testing and automation experience overlaps with this opportunity.",
  },
];

const OFFER_LANE_TOPS = [56, 112, 168, 224] as const;
const OFFER_CARD_OFFSET = 52;

type Person = {
  el: HTMLElement;
  image: HTMLImageElement;
  offer: HTMLElement | null;
  offerIndex: number;
  x: number;
  groundY: number;
  width: number;
  height: number;
  direction: 1 | -1;
  speed: number;
  depth: number;
  phase: number;
  frequency: number;
  state: "walking" | "selected";
  bob: number;
};

type ActiveSignal = {
  person: Person;
  startedAt: number;
};

const easeInOut = (value: number) =>
  value < 0.5
    ? 4 * value * value * value
    : 1 - Math.pow(-2 * value + 2, 3) / 2;

/**
 * JobPilot adaptation of the crowd-and-signal hero supplied by the user.
 * Four featured walkers carry their own persistent opportunity labels.
 * Every role shown is illustrative; no application is sent automatically.
 */
export function OpportunitySignalHero() {
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const stage = root?.querySelector<HTMLElement>(".jp-crowd-stage");
    const canvas = root?.querySelector<HTMLCanvasElement>(".jp-crowd-canvas");
    const review = root?.querySelector<HTMLElement>(".jp-crowd-review");
    const peopleLayer = root?.querySelector<HTMLElement>(".jp-crowd-people");
    const motionToggle = root?.querySelector<HTMLButtonElement>("[data-crowd-motion-toggle]");
    const motionToggleLabel = motionToggle?.querySelector<HTMLElement>("[data-crowd-motion-label]");

    if (!root || !stage || !canvas || !peopleLayer || !review || !motionToggle) {
      return;
    }

    const context = canvas.getContext("2d");
    const personElements = Array.from(
      peopleLayer.querySelectorAll<HTMLElement>("[data-crowd-person]"),
    );
    if (personElements.length === 0) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const smallScreen = () => stage.clientWidth < 540;
    const offerWidth = () => (smallScreen() ? 138 : 166);

    let width = stage.clientWidth;
    let height = stage.clientHeight;
    let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    let animationFrame = 0;
    let previousFrame = performance.now();
    let elapsed = 0;
    let nextSignalAt = 0.8;
    let opportunityCursor = 0;
    let active: ActiveSignal | null = null;
    let isDisposed = false;
    let motionEnabled = !prefersReducedMotion;

    let seed = 91731;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };

    const people: Person[] = personElements.map((el, index) => ({
      el,
      image: el.querySelector("img") as HTMLImageElement,
      offer: el.querySelector<HTMLElement>("[data-crowd-offer]"),
      offerIndex: Number(el.dataset.offerIndex ?? -1),
      x: 0,
      groundY: 0,
      width: 0,
      height: 0,
      direction: index % 2 === 0 ? 1 : -1,
      speed: 0,
      depth: 0,
      phase: random() * Math.PI * 2,
      frequency: 1.5 + random() * 1.4,
      state: "walking",
      bob: 0,
    }));

    const setVisible = (element: HTMLElement, visible: boolean) => {
      element.dataset.visible = visible ? "1" : "0";
    };

    const setPersonSizeAndLane = (person: Person) => {
      const compact = smallScreen();
      const featured = person.offerIndex >= 0;
      person.width = featured
        ? (compact ? 56 : 76) + person.depth * (compact ? 18 : 30)
        : (compact ? 53 : 78) + person.depth * (compact ? 48 : 83);
      person.height = person.width * 1.35;

      if (featured) {
        person.groundY =
          OFFER_LANE_TOPS[person.offerIndex] + person.height * 0.78 + OFFER_CARD_OFFSET;
        if (person.offer) {
          person.offer.style.left = person.width / 2 + "px";
          person.offer.style.top = (person.height * 0.22 - OFFER_CARD_OFFSET) + "px";
        }
      } else {
        person.groundY = height * (0.42 + person.depth * 0.42);
      }

      person.el.style.width = person.width.toFixed(1) + "px";
      person.el.style.height = person.height.toFixed(1) + "px";
    };

    const placePerson = (person: Person, anywhere: boolean) => {
      const compact = smallScreen();
      const featured = person.offerIndex >= 0;
      const featuredDepths = [0.28, 0.44, 0.60, 0.76];

      person.depth = featured
        ? featuredDepths[person.offerIndex]
        : 0.2 + random() * 0.8;
      setPersonSizeAndLane(person);

      person.direction = random() < 0.5 ? 1 : -1;
      person.x = anywhere
        ? random() * width
        : person.direction > 0
          ? -person.width
          : width + person.width;

      if (featured) {
        const edge = offerWidth() / 2 + 8;
        person.x = Math.max(edge, Math.min(width - edge, person.x));
        person.speed = (compact ? 13 : 17) + random() * (compact ? 9 : 13);
        person.el.classList.add("jp-crowd-person--featured");
        person.el.style.zIndex = String(88 + person.offerIndex);
      } else {
        person.speed = (compact ? 20 : 24) + random() * (compact ? 27 : 38);
        person.el.classList.remove("jp-crowd-person--featured");
        person.el.style.zIndex = String(Math.round(person.depth * 70));
      }

      person.phase = random() * Math.PI * 2;
      person.frequency = 1.4 + random() * 1.8;
      person.bob = 0;
      person.state = "walking";
      person.el.classList.remove("is-selected");
      person.image.src = PEOPLE[(random() * PEOPLE.length) | 0];
      person.image.style.filter =
        "blur(" + ((1 - person.depth) * 0.75).toFixed(2) + "px) brightness(" +
        (0.68 + person.depth * 0.32).toFixed(2) + ") saturate(" +
        (0.65 + person.depth * 0.35).toFixed(2) + ")";
      person.image.style.transform = "scaleX(" + person.direction + ")";
    };

    const drawPerson = (person: Person, now: number) => {
      const walk = Math.sin(now * Math.PI * person.frequency + person.phase);
      const featured = person.offerIndex >= 0;
      person.bob =
        -Math.abs(walk) * (featured ? 1.1 : 1.2 + person.depth * 2.2) *
        (person.state === "selected" ? 0.2 : 1);

      const x = person.x - person.width / 2;
      const y = person.groundY - person.height + person.bob;
      const lean = featured || person.state === "selected" ? 0 : walk * 0.65;

      person.el.style.transform =
        "translate3d(" + x.toFixed(1) + "px, " + y.toFixed(1) +
        "px, 0) rotate(" + lean.toFixed(2) + "deg)";
    };

    const resize = () => {
      width = stage.clientWidth;
      height = stage.clientHeight;
      pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.max(1, Math.round(width * pixelRatio));
      canvas.height = Math.max(1, Math.round(height * pixelRatio));
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      context?.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

      people.forEach((person) => {
        if (person.width === 0) {
          placePerson(person, true);
        } else {
          setPersonSizeAndLane(person);
          if (person.offerIndex >= 0) {
            const edge = offerWidth() / 2 + 8;
            person.x = Math.max(edge, Math.min(width - edge, person.x));
          } else {
            person.x = Math.min(width + person.width, Math.max(-person.width, person.x));
          }
        }
      });
      people.forEach((person) => drawPerson(person, elapsed));

      if (!motionEnabled && context) {
        context.clearRect(0, 0, width, height);
        drawStaticPath(context, active?.person ?? people.find((person) => person.offerIndex === 0) ?? people[0]);
      }
    };

    const headPosition = (person: Person) => ({
      x: person.x,
      y: person.groundY - person.height * 0.78 + person.bob,
    });

    const drawDocument = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      rotation: number,
      scale: number,
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.scale(scale, scale);
      ctx.shadowColor = "rgba(75, 200, 162, 0.7)";
      ctx.shadowBlur = 15;
      ctx.fillStyle = "#f4f7eb";
      ctx.strokeStyle = "#4bc8a2";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-11, -14, 22, 28, 4);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-6, -5);
      ctx.lineTo(6, -5);
      ctx.moveTo(-6, 0);
      ctx.lineTo(6, 0);
      ctx.moveTo(-6, 5);
      ctx.lineTo(3, 5);
      ctx.stroke();
      ctx.restore();
    };

    const drawPath = (now: number, activeSignal: ActiveSignal) => {
      if (!context) return;
      const age = now - activeSignal.startedAt;
      const head = headPosition(activeSignal.person);
      const startX = head.x;
      const startY = head.y;
      const endX = width / 2;
      const endY = height * 0.72;
      const controlX = (startX + endX) / 2;
      const controlY = Math.min(startY, endY) - Math.max(34, Math.abs(endX - startX) * 0.12);
      const point = (progress: number) => {
        const inverse = 1 - progress;
        return {
          x: inverse * inverse * startX + 2 * inverse * progress * controlX + progress * progress * endX,
          y: inverse * inverse * startY + 2 * inverse * progress * controlY + progress * progress * endY,
        };
      };

      context.save();
      context.beginPath();
      context.moveTo(startX, startY);
      context.quadraticCurveTo(controlX, controlY, endX, endY);
      context.lineWidth = 1.25;
      context.strokeStyle = "rgba(75, 200, 162, 0.46)";
      context.setLineDash(age < 2.9 ? [3, 7] : []);
      context.lineDashOffset = -now * 22;
      context.globalAlpha = age > 5.9 ? Math.max(0, (7.1 - age) / 1.2) : 0.8;
      context.stroke();
      context.restore();

      if (age >= 2.85 && age < 4.05) {
        const progress = easeInOut(Math.min(1, (age - 2.85) / 1.2));
        const position = point(progress);
        const after = point(Math.min(1, progress + 0.02));
        const angle = Math.atan2(after.y - position.y, after.x - position.x);
        drawDocument(
          context,
          position.x,
          position.y,
          angle,
          Math.min(1, Math.max(0.35, (age - 2.85) / 0.18)),
        );
      } else if (age >= 4.05 && age < 5.9) {
        const position = point(1);
        drawDocument(context, position.x, position.y, 0, 0.82);
      }
    };

    function drawStaticPath(ctx: CanvasRenderingContext2D, person: Person) {
      const head = headPosition(person);
      const endX = width / 2;
      const endY = height * 0.72;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(head.x, head.y);
      ctx.quadraticCurveTo(width * 0.44, height * 0.35, endX, endY);
      ctx.strokeStyle = "rgba(75, 200, 162, 0.7)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
      ctx.restore();
      drawDocument(ctx, endX, endY, 0, 0.82);
    }

    const startSignal = (now: number) => {
      const featuredPeople = people.filter((person) => person.offerIndex >= 0);
      if (featuredPeople.length === 0) return;

      const person = featuredPeople[opportunityCursor % featuredPeople.length];
      opportunityCursor += 1;

      person.state = "selected";
      person.el.classList.add("is-selected");
      person.el.style.zIndex = "126";
      person.image.style.filter = "drop-shadow(0 0 13px rgba(75, 200, 162, 0.56))";

      active = { person, startedAt: now };
      nextSignalAt = now + 8.25;
      setVisible(review, false);
    };

    const animateFrame = (timestamp: number) => {
      if (isDisposed || !motionEnabled) {
        animationFrame = 0;
        return;
      }
      if (document.hidden) {
        animationFrame = requestAnimationFrame(animateFrame);
        previousFrame = timestamp;
        return;
      }

      const delta = Math.min(0.08, Math.max(0, (timestamp - previousFrame) / 1000));
      previousFrame = timestamp;
      elapsed += delta;

      for (const person of people) {
        if (person.offerIndex >= 0) {
          const edge = offerWidth() / 2 + 8;
          person.x += person.direction * person.speed * delta;
          if (person.x < edge) {
            person.x = edge;
            person.direction = 1;
            person.image.style.transform = "scaleX(1)";
          } else if (person.x > width - edge) {
            person.x = width - edge;
            person.direction = -1;
            person.image.style.transform = "scaleX(-1)";
          }
        } else {
          person.x += person.direction * person.speed * delta;
          if (person.x > width + person.width || person.x < -person.width) {
            placePerson(person, false);
          }
        }
        drawPerson(person, elapsed);
      }

      if (!active && elapsed >= nextSignalAt) {
        startSignal(elapsed);
      }

      if (context) context.clearRect(0, 0, width, height);

      if (active) {
        const age = elapsed - active.startedAt;
        drawPath(elapsed, active);
        setVisible(review, age >= 3.95 && age < 7.1);

        if (age >= 7.15) {
          active.person.state = "walking";
          active.person.el.classList.remove("is-selected");
          active.person.el.style.zIndex = String(88 + active.person.offerIndex);
          active.person.image.style.filter =
            "blur(" + ((1 - active.person.depth) * 0.75).toFixed(2) + "px) brightness(" +
            (0.68 + active.person.depth * 0.32).toFixed(2) + ") saturate(" +
            (0.65 + active.person.depth * 0.35).toFixed(2) + ")";
          active = null;
          setVisible(review, false);
        }
      }

      animationFrame = requestAnimationFrame(animateFrame);
    };

    const syncMotionToggle = () => {
      motionToggle.setAttribute("aria-pressed", String(motionEnabled));
      motionToggle.setAttribute(
        "aria-label",
        motionEnabled ? "Pause the hero animation" : "Play the hero animation",
      );
      if (motionToggleLabel) {
        motionToggleLabel.textContent = motionEnabled ? "Pause animation" : "Play animation";
      }
    };

    const startAnimation = () => {
      if (isDisposed || !motionEnabled || animationFrame) return;
      previousFrame = performance.now();
      animationFrame = requestAnimationFrame(animateFrame);
    };

    const onMotionToggle = () => {
      motionEnabled = !motionEnabled;
      syncMotionToggle();

      if (motionEnabled) {
        startAnimation();
      } else {
        cancelAnimationFrame(animationFrame);
        animationFrame = 0;
        if (context) {
          context.clearRect(0, 0, width, height);
          drawStaticPath(
            context,
            active?.person ?? people.find((person) => person.offerIndex === 0) ?? people[0],
          );
        }
        setVisible(review, true);
      }
    };

    const resizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    resizeObserver?.observe(stage);
    window.addEventListener("resize", resize, { passive: true });
    motionToggle.addEventListener("click", onMotionToggle);

    resize();
    people.forEach((person) => drawPerson(person, 0));
    syncMotionToggle();

    if (motionEnabled) {
      startAnimation();
    } else {
      if (context) {
        context.clearRect(0, 0, width, height);
        drawStaticPath(
          context,
          people.find((person) => person.offerIndex === 0) ?? people[0],
        );
      }
      setVisible(review, true);
    }

    const onVisibilityChange = () => {
      previousFrame = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(animationFrame);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", resize);
      motionToggle.removeEventListener("click", onMotionToggle);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <section ref={rootRef} className="jp-crowd-hero" aria-labelledby="jp-crowd-heading">
      <div className="jp-crowd-hero__ambient" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      <div className="jp-crowd-hero__content">
        <p className="jp-crowd-kicker"><span /> Career signals, made clearer</p>
        <h1 id="jp-crowd-heading">
          Find the roles that <em>fit you.</em>
        </h1>
        <p className="jp-crowd-lead">
          JobPilot connects your real experience to relevant opportunities, prepares thoughtful applications, and leaves every final decision with you.
        </p>
        <div className="jp-crowd-actions">
          <Link href="/register" className="jp-button jp-button--primary">
            Start your job search <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <a href="#how-it-works" className="jp-button jp-button--secondary">
            See how it works <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
        <div className="jp-crowd-proof">
          <span><Check aria-hidden="true" /> CV-grounded matching</span>
          <span><Check aria-hidden="true" /> Approval-first applications</span>
          <span><Check aria-hidden="true" /> Built for your next move</span>
        </div>
        <button
          className="jp-crowd-motion-toggle"
          type="button"
          data-crowd-motion-toggle
          aria-label="Pause the hero animation"
          aria-pressed="true"
        >
          <span className="jp-crowd-motion-toggle__icon" aria-hidden="true">Ⅱ</span>
          <span data-crowd-motion-label>Pause animation</span>
        </button>
      </div>

      <div className="jp-crowd-stage">
        <div className="jp-crowd-floor" aria-hidden="true" />
        <div className="jp-crowd-people" aria-hidden="true">
          {Array.from({ length: 34 }, (_, index) => {
            const opportunity = OPPORTUNITIES[index] ?? null;
            return (
              <div
                className={"jp-crowd-person" + (opportunity ? " jp-crowd-person--featured" : "")}
                data-crowd-person
                data-offer-index={opportunity ? index : undefined}
                key={index}
              >
                <span className="jp-crowd-person__fallback" />
                <img src={PEOPLE[index % PEOPLE.length]} alt="" draggable={false} decoding="async" />
                {opportunity && (
                  <span className="jp-crowd-person__offer" data-crowd-offer>
                    <span className="jp-crowd-person__offer-tag">{opportunity.tag}</span>
                    <strong>{opportunity.role}</strong>
                    <small>{opportunity.location} · {opportunity.skills}</small>
                  </span>
                )}
                <span className="jp-crowd-person__match"><Check aria-hidden="true" /></span>
              </div>
            );
          })}
        </div>
        <canvas className="jp-crowd-canvas" aria-hidden="true" />
        <div className="jp-crowd-hub" aria-hidden="true"><span>J</span></div>
        <div className="jp-crowd-review" data-visible="0">
          <div className="jp-crowd-review__top"><span><Check aria-hidden="true" /></span> JobPilot workflow</div>
          <strong>Draft ready for your review</strong>
          <div className="jp-crowd-review__files">
            <span><i /> Tailored CV draft</span>
            <span><i /> Application notes</span>
          </div>
          <div className="jp-crowd-review__foot">Nothing is submitted without your approval</div>
        </div>
      </div>

      <div className="jp-crowd-hero__bottomline">
        Relevant roles · Clear match signals · Your approval, always
      </div>
    </section>
  );
}
