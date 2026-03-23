<script>
  import { createEventDispatcher, onMount } from "svelte";
  import Icon from "@iconify/svelte";

  const dispatch = createEventDispatcher();

  let visible = false;

  const pillars = [
    {
      icon: "mdi:lightning-bolt-outline",
      title: "Tactical Clarity",
      text: "Every interaction is designed to expose intent fast, reduce ambiguity, and keep the pressure on decisions, not interface friction.",
    },
    {
      icon: "mdi:database-sync-outline",
      title: "Realtime Confidence",
      text: "State updates are framed for immediate comprehension so players understand what changed, why it changed, and what they can do next.",
    },
    {
      icon: "mdi:shield-check-outline",
      title: "Security by Design",
      text: "The experience is built around defensive defaults: validated input, membership checks, bounded logs, and deterministic turn handling.",
    },
    {
      icon: "mdi:palette-swatch-outline",
      title: "Deliberate Aesthetics",
      text: "A restrained neon-cyan language replaces visual noise with signal, guiding attention through contrast, rhythm, and motion restraint.",
    },
    {
      icon: "mdi:gauge",
      title: "Performance Budget",
      text: "Animation, media, and rendering are shaped around practical device limits, so atmosphere stays rich without burning battery.",
    },
    {
      icon: "mdi:account-group-outline",
      title: "Social Leverage",
      text: "The UI amplifies bluff dynamics: turn ownership, claim windows, and challenge context are readable at a glance under pressure.",
    },
  ];

  const milestones = [
    {
      stage: "v1 Foundation",
      detail:
        "Core game loop, multiplayer synchronization, and scene architecture built around predictable interaction flow.",
    },
    {
      stage: "v2 Hardening",
      detail:
        "Realtime guards, intent pipeline support, bounded chat/log streams, and Firebase security artifacts introduced.",
    },
    {
      stage: "v3 Experience",
      detail:
        "Blue-system visual overhaul, reduced clipping risk, improved responsive readability, and richer tactical guidance.",
    },
  ];

  function close() {
    dispatch("close");
  }

  onMount(() => {
    const timer = setTimeout(() => {
      visible = true;
    }, 80);

    return () => clearTimeout(timer);
  });
</script>

<section class="about-shell" class:visible aria-label="About Coup Reformation">
  <div class="fx fx-grid" aria-hidden="true"></div>
  <div class="fx fx-glow" aria-hidden="true"></div>
  <div class="fx fx-noise" aria-hidden="true"></div>

  <div class="about-wrap">
    <header class="hero card">
      <p class="eyebrow">Mission Control</p>
      <h1>
        A cleaner battlefield for
        <span>deception, timing, and nerve.</span>
      </h1>
      <p class="lede">
        Coup Reformation is a multiplayer strategy interface focused on rapid
        comprehension under pressure. The product goal is simple: less UI noise,
        faster tactical intent, tighter trust boundaries.
      </p>

      <div class="hero-metrics" aria-label="Project highlights">
        <div class="metric">
          <span class="k">Realtime Sync</span>
          <span class="v">Sub-second feedback loops</span>
        </div>
        <div class="metric">
          <span class="k">Secure Flows</span>
          <span class="v">Validated writes + bounded streams</span>
        </div>
        <div class="metric">
          <span class="k">UI Direction</span>
          <span class="v">Minimal neon-cyan tactical language</span>
        </div>
      </div>

      <div class="hero-actions">
        <button type="button" class="btn primary" on:click={close}>
          <Icon icon="mdi:keyboard-return" />
          Return to Menu
        </button>
        <a href="#pillars" class="btn ghost">
          <Icon icon="mdi:compass-outline" />
          Explore Design Pillars
        </a>
      </div>
    </header>

    <section id="pillars" class="panel">
      <div class="panel-head">
        <h2>Design Pillars</h2>
        <p>Built for competitive readability with cinematic restraint.</p>
      </div>

      <div class="pillars-grid">
        {#each pillars as pillar (pillar.title)}
          <article class="pillar-card">
            <div class="icon-wrap" aria-hidden="true">
              <Icon icon={pillar.icon} />
            </div>
            <h3>{pillar.title}</h3>
            <p>{pillar.text}</p>
          </article>
        {/each}
      </div>
    </section>

    <section class="panel manifesto">
      <div class="panel-head">
        <h2>Product Manifest</h2>
        <p>What this UI refuses to compromise.</p>
      </div>

      <ul>
        <li>
          <strong>Fast cognition:</strong> key actions, claim windows, and risk
          states should be understandable in under two seconds.
        </li>
        <li>
          <strong>Defensive defaults:</strong> network writes are treated as
          hostile by default and validated at multiple layers.
        </li>
        <li>
          <strong>Progressive enhancement:</strong> advanced color/motion effects
          ship with support-query fallbacks so weak browsers remain stable.
        </li>
        <li>
          <strong>Mood without clutter:</strong> atmosphere supports gameplay; it
          never blocks the tactical core.
        </li>
      </ul>
    </section>

    <section class="panel roadmap">
      <div class="panel-head">
        <h2>Evolution Path</h2>
        <p>How the project is maturing from prototype to dependable product.</p>
      </div>

      <div class="timeline">
        {#each milestones as item, i (item.stage)}
          <article class="step">
            <span class="dot" aria-hidden="true">{i + 1}</span>
            <div>
              <h3>{item.stage}</h3>
              <p>{item.detail}</p>
            </div>
          </article>
        {/each}
      </div>
    </section>
  </div>
</section>

<style>
  :global(:root) {
    --about-bg-a: #060d1d;
    --about-bg-b: #09142b;
    --about-bg-c: #0b1d3a;
    --about-card: rgba(9, 22, 43, 0.72);
    --about-line: rgba(116, 198, 255, 0.32);
    --about-line-soft: rgba(116, 198, 255, 0.14);
    --about-text: #e9f4ff;
    --about-dim: #a9c4df;
    --about-accent: #70c8ff;
    --about-accent-2: #42a5ff;
  }

  @supports (color: oklch(70% 0.12 240)) {
    :global(:root) {
      --about-bg-a: oklch(13% 0.04 250);
      --about-bg-b: oklch(16% 0.05 248);
      --about-bg-c: oklch(20% 0.07 245);
      --about-card: oklch(18% 0.04 248 / 0.68);
      --about-line: oklch(79% 0.11 234 / 0.34);
      --about-line-soft: oklch(79% 0.11 234 / 0.16);
      --about-text: oklch(96% 0.02 245);
      --about-dim: oklch(82% 0.04 240);
      --about-accent: oklch(80% 0.12 232);
      --about-accent-2: oklch(72% 0.14 245);
    }
  }

  .about-shell {
    position: relative;
    min-height: 100%;
    height: 100%;
    overflow-x: hidden;
    overflow-y: auto;
    color: var(--about-text);
    background:
      radial-gradient(120% 90% at 8% 8%, rgba(62, 165, 255, 0.2), transparent 58%),
      radial-gradient(100% 80% at 94% 4%, rgba(45, 109, 255, 0.14), transparent 62%),
      linear-gradient(140deg, var(--about-bg-a), var(--about-bg-b) 48%, var(--about-bg-c));
    opacity: 0;
    transform: translateY(16px) scale(0.992);
    transition:
      opacity 480ms var(--ease-smooth),
      transform 480ms var(--ease-smooth);
    isolation: isolate;
  }

  .about-shell.visible {
    opacity: 1;
    transform: translateY(0) scale(1);
  }

  .fx {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 0;
  }

  .fx-grid {
    background:
      radial-gradient(90rem 42rem at 52% -8%, rgba(120, 198, 255, 0.12), transparent 62%),
      linear-gradient(180deg, rgba(122, 198, 255, 0.06), transparent 42%);
    opacity: 0.5;
    transform: translateZ(0);
    backface-visibility: hidden;
  }

  .fx-glow {
    background:
      radial-gradient(48rem 26rem at 84% 18%, rgba(80, 164, 255, 0.2), transparent 75%),
      radial-gradient(50rem 30rem at 16% 88%, rgba(78, 204, 255, 0.18), transparent 78%);
    opacity: 0.78;
    animation: glowShift 9s ease-in-out infinite alternate;
    transform: translateZ(0);
    backface-visibility: hidden;
  }

  .fx-noise {
    opacity: 0.07;
    background: linear-gradient(
      180deg,
      rgba(164, 216, 255, 0.08) 0%,
      rgba(96, 178, 255, 0.02) 34%,
      transparent 100%
    );
    transform: translateZ(0);
    backface-visibility: hidden;
  }

  .about-wrap {
    position: relative;
    z-index: 1;
    width: min(1180px, 100%);
    margin: 0 auto;
    padding: clamp(1rem, 2.2vw, 2.2rem);
    display: grid;
    gap: clamp(1rem, 2vw, 1.6rem);
  }

  .card,
  .panel {
    border: 1px solid var(--about-line);
    border-radius: 24px;
    background: var(--about-card);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.08),
      0 18px 60px rgba(6, 18, 40, 0.48);
    overflow: visible;
  }

  .hero {
    padding: clamp(1.1rem, 3vw, 2.6rem);
    display: grid;
    gap: 1rem;
  }

  .eyebrow {
    margin: 0;
    color: var(--about-accent);
    text-transform: uppercase;
    letter-spacing: 0.16em;
    font-family: var(--font-mono);
    font-size: 0.78rem;
  }

  h1 {
    margin: 0;
    font-family: var(--font-h);
    font-size: clamp(1.9rem, 5.6vw, 4.2rem);
    line-height: 1.04;
    letter-spacing: 0.01em;
    text-wrap: balance;
  }

  h1 span {
    display: block;
    color: var(--about-accent);
    text-shadow: 0 0 26px rgba(96, 176, 255, 0.28);
  }

  .lede {
    margin: 0;
    color: var(--about-dim);
    max-width: 74ch;
    font-size: clamp(1rem, 2.3vw, 1.16rem);
    line-height: 1.72;
  }

  .hero-metrics {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.8rem;
  }

  .metric {
    border: 1px solid var(--about-line-soft);
    border-radius: 16px;
    background: rgba(9, 22, 43, 0.4);
    padding: 0.72rem 0.82rem;
    display: grid;
    gap: 0.28rem;
  }

  .metric .k {
    color: var(--about-accent);
    font-family: var(--font-mono);
    font-size: 0.74rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .metric .v {
    color: var(--about-text);
    font-size: 0.95rem;
    line-height: 1.4;
  }

  .hero-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.62rem;
  }

  .btn {
    display: inline-flex;
    align-items: center;
    gap: 0.42rem;
    border-radius: 999px;
    border: 1px solid var(--about-line);
    color: var(--about-text);
    background: rgba(9, 22, 43, 0.42);
    text-decoration: none;
    padding: 0.58rem 0.92rem;
    font-family: var(--font-mono);
    font-size: 0.8rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    cursor: pointer;
    transition:
      transform 180ms ease,
      border-color 180ms ease,
      background-color 180ms ease;
  }

  .btn:hover {
    transform: translateY(-1px);
    border-color: var(--about-accent);
  }

  .btn.primary {
    background: linear-gradient(120deg, rgba(65, 146, 255, 0.42), rgba(67, 196, 255, 0.28));
  }

  .btn.ghost {
    background: rgba(8, 20, 40, 0.32);
  }

  .panel {
    padding: clamp(1rem, 2.3vw, 1.5rem);
  }

  .panel-head {
    display: grid;
    gap: 0.35rem;
    margin-bottom: 0.84rem;
  }

  .panel-head h2 {
    margin: 0;
    font-family: var(--font-h);
    font-size: clamp(1.25rem, 3.4vw, 2.1rem);
    color: var(--about-text);
    letter-spacing: 0.01em;
    line-height: 1.15;
  }

  .panel-head p {
    margin: 0;
    color: var(--about-dim);
  }

  .pillars-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.8rem;
  }

  .pillar-card {
    border: 1px solid var(--about-line-soft);
    border-radius: 16px;
    background: rgba(7, 19, 39, 0.4);
    padding: 0.95rem;
    display: grid;
    gap: 0.48rem;
    min-height: 182px;
  }

  .icon-wrap {
    width: 42px;
    height: 42px;
    border-radius: 12px;
    display: grid;
    place-items: center;
    color: var(--about-accent);
    border: 1px solid var(--about-line);
    background: rgba(7, 17, 35, 0.68);
    font-size: 1.25rem;
  }

  .pillar-card h3 {
    margin: 0;
    font-family: var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-size: 0.86rem;
    color: var(--about-text);
  }

  .pillar-card p {
    margin: 0;
    color: var(--about-dim);
    line-height: 1.56;
    font-size: 0.95rem;
  }

  .manifesto ul {
    margin: 0;
    padding-left: 1.2rem;
    display: grid;
    gap: 0.66rem;
    color: var(--about-dim);
    line-height: 1.65;
  }

  .manifesto strong {
    color: var(--about-text);
  }

  .timeline {
    display: grid;
    gap: 0.68rem;
  }

  .step {
    border: 1px solid var(--about-line-soft);
    border-radius: 14px;
    background: rgba(7, 19, 39, 0.36);
    padding: 0.82rem;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.7rem;
    align-items: start;
  }

  .dot {
    display: inline-grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 999px;
    border: 1px solid var(--about-line);
    color: var(--about-accent);
    font-family: var(--font-mono);
    font-size: 0.72rem;
    margin-top: 0.06rem;
    background: rgba(10, 24, 47, 0.76);
  }

  .step h3 {
    margin: 0 0 0.26rem;
    font-size: 1rem;
    color: var(--about-text);
    font-family: var(--font-h);
    line-height: 1.2;
  }

  .step p {
    margin: 0;
    color: var(--about-dim);
    line-height: 1.58;
  }

  @supports (text-wrap: balance) {
    h1,
    .panel-head h2 {
      text-wrap: balance;
    }
  }

  @supports (background: color-mix(in oklab, white 60%, black)) {
    .btn:hover {
      background: color-mix(in oklab, var(--about-card) 62%, var(--about-accent) 16%);
    }

    .metric,
    .pillar-card,
    .step {
      border-color: color-mix(in oklab, var(--about-accent) 32%, transparent);
    }
  }

  @supports not (background: color-mix(in oklab, white 60%, black)) {
    .btn:hover {
      background: rgba(61, 158, 255, 0.22);
    }
  }

  @media (max-width: 980px) {
    .hero-metrics,
    .pillars-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 720px) {
    .about-wrap {
      padding: 0.9rem;
      gap: 0.9rem;
    }

    .hero-metrics,
    .pillars-grid {
      grid-template-columns: 1fr;
    }

    .btn {
      width: 100%;
      justify-content: center;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .about-shell,
    .fx-glow,
    .btn {
      animation: none !important;
      transition-duration: 0ms !important;
    }
  }

  @keyframes glowShift {
    0% {
      transform: translate3d(0, 0, 0) scale(1);
      opacity: 0.86;
    }
    100% {
      transform: translate3d(-1.3%, 1%, 0) scale(1.02);
      opacity: 1;
    }
  }
</style>
