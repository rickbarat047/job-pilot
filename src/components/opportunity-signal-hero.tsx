"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Check, Sparkles } from "lucide-react";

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

type Person = {
  el: HTMLElement;
  image: HTMLImageElement;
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
  opportunity: Opportunity;
  startedAt: number;
};

const easeInOut = (value: number) =>
  value < 0.5
    ? 4 * value * value * value
    : 1 - Math.pow(-2 * value + 2, 3) / 2;

/**
 * JobPilot adaptation of the crowd-and-signal hero supplied by the user.
 * The moving figures and example roles are illustrative. No application is
 * sent; the sequence ends with drafts ready for the user's review.
 */
export function OpportunitySignalHero() {
  const rootRef = useRef<HTMLElement>(null);
  const [activeOpportunity, setActiveOpportunity] = useState(OPPORTUNITIES[0]);

  useEffect(() => {
    const root = rootRef.current;
    const stage = root?.querySelector<HTMLElement>(".jp-crowd-stage");
    const canvas = root?.querySelector<HTMLCanvasElement>(".jp-crowd-canvas");
    const signal = root?.querySelector<HTMLElement>(".jp-crowd-signal");
    const insight = root?.querySelector<HTMLElement>(".jp-crowd-insight");
    const insightText = root?.querySelector<HTMLElement>(".jp-crowd-insight__text");
    const review = root?.querySelector<HTMLElement>(".jp-crowd-review");
    const peopleLayer = root?.querySelector<HTMLElement>(".jp-crowd-people");

    if (!root || !stage || !canvas || !peopleLayer || !signal || !insight || !insightText || !review) {
      return;
    }

    const context = canvas.getContext("2d");
    const personElements = Array.from(
      peopleLayer.querySelectorAll<HTMLElement>("[data-crowd-person]"),
    );
    if (personElements.length === 0) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const smallScreen = () => stage.clientWidth < 540;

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

    const placePerson = (person: Person, anywhere: boolean) => {
      const compact = smallScreen();
      person.depth = 0.2 + random() * 0.8;
      person.width = (compact ? 53 : 78) + person.depth * (compact ? 48 : 83);
      person.height = person.width * 1.35;
      person.direction = random() < 0.5 ? 1 : -1;
      person.x = anywhere
        ? random() * width
        : person.direction > 0
          ? -person.width
          : width + person.width;
      person.groundY = height * (0.42 + person.depth * 0.42);
      person.speed = (compact ? 20 : 24) + random() * (compact ? 27 : 38);
      person.phase = random() * Math.PI * 2;
      person.frequency = 1.4 + random() * 1.8;
      person.bob = 0;
      person.state = "walking";
      person.el.classList.remove("is-selected");
      person.el.style.width = person.width.toFixed(1) + "px";
      person.el.style.height = person.height.toFixed(1) + "px";
      person.el.style.zIndex = String(Math.round(person.depth * 70));
      person.image.src = PEOPLE[(random() * PEOPLE.length) | 0];
      person.image.style.filter =
        "blur(" + ((1 - person.depth) * 0.75).toFixed(2) + "px) brightness(" +
        (0.68 + person.depth * 0.32).toFixed(2) + ") saturate(" +
        (0.65 + person.depth * 0.35).toFixed(2) + ")";
      person.image.style.transform = "scaleX(" + person.direction + ")";
    };

    const drawPerson = (person: Person, now: number) => {
      const walk = Math.sin(now * Math.PI * person.frequency + person.phase);
      person.bob =
        -Math.abs(walk) * (1.2 + person.depth * 2.2) *
        (person.state === "selected" ? 0.2 : 1);

      const x = person.x - person.width / 2;
      const y = person.groundY - person.height + person.bob;
      const lean = person.state === "selected" ? 0 : walk * 0.65;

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
        if (person.width === 0) placePerson(person, true);
        else {
          person.x = Math.min(width + person.width, Math.max(-person.width, person.x));
          person.groundY = height * (0.42 + person.depth * 0.42);
          person.width = (smallScreen() ? 53 : 78) + person.depth * (smallScreen() ? 48 : 83);
          person.height = person.width * 1.35;
          person.el.style.width = person.width + "px";
          person.el.style.height = person.height + "px";
        }
      });

      if (reducedMotion && context) drawStaticPath(context);
    };

    const choosePerson = () => {
      const candidates = people.filter(
        (person) =>
          person.state === "walking" &&
          person.depth > 0.43 &&
          person.x > width * 0.13 &&
          person.x < width * 0.87,
      );
      if (candidates.length > 0) {
        const middle = width / 2;
        candidates.sort(
          (a, b) =>
            Math.abs(a.x - middle) - Math.abs(b.x - middle),
        );
        return candidates[Math.min(candidates.length - 1, Math.floor(random() * Math.min(5, candidates.length)))];
      }
      return people[Math.floor(random() * people.length)];
    };

    const startSignal = (now: number) => {
      const person = choosePerson();
      const opportunity = OPPORTUNITIES[opportunityCursor++ % OPPORTUNITIES.length];

      person.state = "selected";
      person.el.classList.add("is-selected");
      person.el.style.zIndex = "120";
      person.image.style.filter = "drop-shadow(0 0 13px rgba(75, 200, 162, 0.56))";
      setActiveOpportunity(opportunity);

      active = { person, opportunity, startedAt: now };
      nextSignalAt = now + 8.25;
      insightText.textContent = "";
      setVisible(signal, false);
      setVisible(insight, false);
      setVisible(review, false);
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

    function drawStaticPath(ctx: CanvasRenderingContext2D) {
      const headX = width * 0.32;
      const headY = height * 0.49;
      const endX = width / 2;
      const endY = height * 0.72;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(headX, headY);
      ctx.quadraticCurveTo(width * 0.44, height * 0.35, endX, endY);
      ctx.strokeStyle = "rgba(75, 200, 162, 0.7)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
      ctx.restore();
      drawDocument(ctx, endX, endY, 0, 0.82);
      people[0].el.classList.add("is-selected");
      people[0].el.style.zIndex = "120";
    }

    const updateBubble = (person: Person) => {
      const head = headPosition(person);
      signal.style.transform =
        "translate3d(" + head.x.toFixed(1) + "px, " +
        (head.y - 10).toFixed(1) + "px, 0) translate(-50%, -100%)";
    };

    const animateFrame = (timestamp: number) => {
      if (isDisposed) return;
      if (document.hidden) {
        animationFrame = requestAnimationFrame(animateFrame);
        previousFrame = timestamp;
        return;
      }

      const delta = Math.min(0.08, Math.max(0, (timestamp - previousFrame) / 1000));
      previousFrame = timestamp;
      elapsed += delta;

      for (const person of people) {
        if (person.state === "walking") {
          person.x += person.direction * person.speed * delta;
          if (person.x > width + person.width || person.x < -person.width) {
            placePerson(person, false);
          }
        } else {
          person.x += person.direction * person.speed * 0.08 * delta;
        }
        drawPerson(person, elapsed);
      }

      if (!active && elapsed >= nextSignalAt) {
        startSignal(elapsed);
      }

      if (context) context.clearRect(0, 0, width, height);

      if (active) {
        const age = elapsed - active.startedAt;
        updateBubble(active.person);
        drawPath(elapsed, active);

        setVisible(signal, age >= 0.65 && age < 6.75);
        setVisible(insight, age >= 1.55 && age < 6.85);
        setVisible(review, age >= 3.95 && age < 7.1);

        if (age >= 1.55 && age < 2.7) {
          const count = Math.min(
            active.opportunity.insight.length,
            Math.floor(((age - 1.55) / 0.9) * active.opportunity.insight.length),
          );
          insightText.textContent = active.opportunity.insight.slice(0, count);
        } else if (age >= 2.7) {
          insightText.textContent = active.opportunity.insight;
        }

        if (age >= 7.15) {
          active.person.state = "walking";
          active.person.el.classList.remove("is-selected");
          active.person.el.style.zIndex = String(Math.round(active.person.depth * 70));
          active.person.image.style.filter =
            "blur(" + ((1 - active.person.depth) * 0.75).toFixed(2) + "px) brightness(" +
            (0.68 + active.person.depth * 0.32).toFixed(2) + ") saturate(" +
            (0.65 + active.person.depth * 0.35).toFixed(2) + ")";
          active = null;
          setVisible(signal, false);
          setVisible(insight, false);
          setVisible(review, false);
        }
      }

      animationFrame = requestAnimationFrame(animateFrame);
    };

    const resizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    resizeObserver?.observe(stage);
    window.addEventListener("resize", resize, { passive: true });

    resize();
    people.forEach((person) => drawPerson(person, 0));

    if (reducedMotion) {
      const person = people[0];
      person.x = width * 0.32;
      person.groundY = height * 0.82;
      person.width = smallScreen() ? 85 : 125;
      person.height = person.width * 1.35;
      person.state = "selected";
      person.el.style.width = person.width + "px";
      person.el.style.height = person.height + "px";
      person.el.style.zIndex = "120";
      person.el.classList.add("is-selected");
      person.el.style.transform =
        "translate3d(" + (person.x - person.width / 2).toFixed(1) + "px, " +
        (person.groundY - person.height).toFixed(1) + "px, 0)";
      signal.style.transform =
        "translate3d(" + person.x + "px, " +
        (person.groundY - person.height * 0.8 - 10).toFixed(1) +
        "px, 0) translate(-50%, -100%)";
      insightText.textContent = OPPORTUNITIES[0].insight;
      setActiveOpportunity(OPPORTUNITIES[0]);
      setVisible(signal, true);
      setVisible(insight, true);
      setVisible(review, true);
      if (context) drawStaticPath(context);
    } else {
      animationFrame = requestAnimationFrame(animateFrame);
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
      </div>

      <div className="jp-crowd-stage" aria-hidden="true">
        <div className="jp-crowd-floor" />
        <div className="jp-crowd-people">
          {Array.from({ length: 34 }, (_, index) => (
            <div className="jp-crowd-person" data-crowd-person key={index}>
              <span className="jp-crowd-person__fallback" />
              <img src={PEOPLE[index % PEOPLE.length]} alt="" draggable={false} decoding="async" />
              <span className="jp-crowd-person__match"><Check aria-hidden="true" /></span>
            </div>
          ))}
        </div>
        <canvas className="jp-crowd-canvas" />
        <div className="jp-crowd-signal" data-visible="0">
          <span className="jp-crowd-signal__dot" />
          <span className="jp-crowd-signal__tag">{activeOpportunity.tag}</span>
          <strong>{activeOpportunity.role}</strong>
          <small>{activeOpportunity.location} · {activeOpportunity.skills}</small>
        </div>

        <div className="jp-crowd-insight" data-visible="0">
          <span className="jp-crowd-insight__label"><Sparkles aria-hidden="true" /> AI · Match insight</span>
          <p className="jp-crowd-insight__text" />
          <span className="jp-crowd-insight__foot">Illustrative match explanation</span>
        </div>

        <div className="jp-crowd-hub"><span>J</span></div>
        <div className="jp-crowd-review" data-visible="0">
          <div className="jp-crowd-review__top">
            <span><Check aria-hidden="true" /></span>
            Preparation complete
          </div>
          <strong>Draft ready for your review</strong>
          <div className="jp-crowd-review__files">
            <span><i /> Resume draft</span>
            <span><i /> Cover letter draft</span>
          </div>
          <div className="jp-crowd-review__foot">Review before submitting</div>
        </div>
      </div>

      <p className="sr-only">
        An illustrative animation shows a stream of people, a relevant role being highlighted,
        a profile-based match explanation, and application drafts arriving for your review.
        The animation does not submit an application.
      </p>
      <span className="jp-crowd-hero__bottomline" aria-hidden="true">
        An opportunity is only a start. Your next move stays yours.
      </span>
    </section>
  );
}
