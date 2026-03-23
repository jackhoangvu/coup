<script>
  import { createEventDispatcher, onMount } from "svelte";
  import Icon from "@iconify/svelte";

  const dispatch = createEventDispatcher();

  let visible = false;
  let activeId = "mission";

  const sections = [
    { id: "mission", label: "Mission", icon: "mdi:target" },
    { id: "setup", label: "Setup", icon: "mdi:cards-playing-outline" },
    { id: "turn", label: "Turn Flow", icon: "mdi:timeline-clock-outline" },
    { id: "actions", label: "Actions", icon: "mdi:lightning-bolt-outline" },
    { id: "counter", label: "Counters", icon: "mdi:shield-check-outline" },
    { id: "challenge", label: "Challenges", icon: "mdi:sword-cross" },
    { id: "endgame", label: "Endgame", icon: "mdi:crown-outline" },
  ];

  const actions = [
    {
      name: "Income",
      effect: "Take 1 coin from the treasury.",
      cost: "0",
      claim: "None",
      block: "No",
      challenge: "No",
    },
    {
      name: "Foreign Aid",
      effect: "Take 2 coins from treasury.",
      cost: "0",
      claim: "None",
      block: "Duke",
      challenge: "No",
    },
    {
      name: "Tax",
      effect: "Take 3 coins.",
      cost: "0",
      claim: "Duke",
      block: "No",
      challenge: "Yes",
    },
    {
      name: "Steal",
      effect: "Take up to 2 coins from target.",
      cost: "0",
      claim: "Captain",
      block: "Captain / Ambassador / Inquisitor",
      challenge: "Yes",
    },
    {
      name: "Assassinate",
      effect: "Target loses one influence.",
      cost: "3",
      claim: "Assassin",
      block: "Contessa",
      challenge: "Yes",
    },
    {
      name: "Exchange",
      effect: "Draw from deck, return chosen cards.",
      cost: "0",
      claim: "Ambassador / Inquisitor",
      block: "No",
      challenge: "Yes",
    },
    {
      name: "Coup",
      effect: "Target must lose one influence.",
      cost: "7",
      claim: "None",
      block: "No",
      challenge: "No",
    },
  ];

  const challengeFlow = [
    "A player declares a claimed action or block.",
    "Any eligible opponent may challenge that claim.",
    "If claim is true: challenger loses one influence.",
    "If claim is false: claimant loses one influence and action/block fails.",
  ];

  const counterPatterns = [
    {
      title: "Reading Tempo",
      text: "Fast confidence with no hesitation often signals real cards or rehearsed bluffs. Compare pace across multiple turns.",
    },
    {
      title: "Coin Pressure",
      text: "Players at 7+ coins force table responses. Use blocks and challenges to control when a coup trigger appears.",
    },
    {
      title: "Challenge Discipline",
      text: "Challenge only when expected value is positive; emotional challenges destroy long-game position.",
    },
  ];

  let observer;

  function close() {
    dispatch("close");
  }

  function jumpTo(id) {
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function onKeyDown(e) {
    if (e.key === "Escape") close();
  }

  onMount(() => {
    const timer = setTimeout(() => {
      visible = true;
    }, 80);

    const targets = sections
      .map((section) => document.getElementById(section.id))
      .filter(Boolean);

    observer = new IntersectionObserver(
      (entries) => {
        const top = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

        if (!top) return;
        activeId = top.target.id;
      },
      {
        root: document.querySelector(".rules-shell"),
        rootMargin: "-20% 0px -60% 0px",
        threshold: [0.15, 0.35, 0.55, 0.75],
      },
    );

    targets.forEach((target) => observer.observe(target));

    return () => {
      clearTimeout(timer);
      if (observer) observer.disconnect();
    };
  });
</script>

<svelte:window on:keydown={onKeyDown} />

<section class="rules-shell" class:visible aria-label="Coup Rules Guide">
  <div class="fx fx-grid" aria-hidden="true"></div>
  <div class="fx fx-glow" aria-hidden="true"></div>
  <div class="fx fx-noise" aria-hidden="true"></div>

  <div class="rules-wrap">
    <header class="hero card">
      <div class="hero-top">
        <p class="eyebrow">Operational Codex</p>
        <button type="button" class="btn ghost" on:click={close}>
          <Icon icon="mdi:close" />
          Close
        </button>
      </div>

      <h1>
        Rules, but readable under
        <span>maximum social pressure.</span>
      </h1>

      <p class="lede">
        This guide is optimized for active play. It keeps definitions brief,
        turn logic explicit, and challenge outcomes unambiguous so table tempo
        stays fast.
      </p>

      <nav class="toc" aria-label="Rule sections">
        {#each sections as section (section.id)}
          <button
            type="button"
            class="toc-btn"
            class:active={activeId === section.id}
            on:click={() => jumpTo(section.id)}
          >
            <Icon icon={section.icon} />
            {section.label}
          </button>
        {/each}
      </nav>
    </header>

    <article class="panel" id="mission">
      <h2>Mission</h2>
      <p>
        Eliminate every opponent's influence. A player is eliminated when both
        influence cards are lost. Last surviving player wins.
      </p>
      <div class="callout">
        <Icon icon="mdi:information-outline" />
        <span>
          At 10+ coins, you must coup on your next action in standard Coup rules.
        </span>
      </div>
    </article>

    <article class="panel" id="setup">
      <h2>Setup</h2>
      <div class="split">
        <div>
          <h3>Each Player</h3>
          <ul>
            <li>Starts with 2 hidden influence cards</li>
            <li>Starts with 2 coins</li>
            <li>Plays in turn order determined at game start</li>
          </ul>
        </div>
        <div>
          <h3>Core Principle</h3>
          <ul>
            <li>You may claim any role at any time</li>
            <li>Claims create challenge risk</li>
            <li>Truth and bluff are both legal tools</li>
          </ul>
        </div>
      </div>
    </article>

    <article class="panel" id="turn">
      <h2>Turn Flow</h2>
      <ol class="flow">
        <li>Active player declares one action.</li>
        <li>Opponents may block if legal for that action.</li>
        <li>Opponents may challenge action or block claims.</li>
        <li>If unresolved, action resolves and turn advances.</li>
      </ol>
    </article>

    <article class="panel" id="actions">
      <h2>Action Matrix</h2>
      <div class="action-table-wrap">
        <table class="action-table">
          <thead>
            <tr>
              <th scope="col">Action</th>
              <th scope="col">Effect</th>
              <th scope="col">Cost</th>
              <th scope="col">Claim</th>
              <th scope="col">Block</th>
              <th scope="col">Challenge</th>
            </tr>
          </thead>
          <tbody>
            {#each actions as action (action.name)}
              <tr>
                <th scope="row">{action.name}</th>
                <td>{action.effect}</td>
                <td>{action.cost}</td>
                <td>{action.claim}</td>
                <td>{action.block}</td>
                <td>{action.challenge}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </article>

    <article class="panel" id="counter">
      <h2>Counterplay Patterns</h2>
      <div class="counter-grid">
        {#each counterPatterns as item (item.title)}
          <section class="counter-card">
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </section>
        {/each}
      </div>
    </article>

    <article class="panel" id="challenge">
      <h2>Challenge Resolution</h2>
      <ol class="flow">
        {#each challengeFlow as step, i (`${i}-${step}`)}
          <li>{step}</li>
        {/each}
      </ol>
      <div class="callout warn">
        <Icon icon="mdi:alert-outline" />
        <span>
          Blunt rule: challenge less, challenge smarter. Late-game chip lead is
          usually worth more than a 50/50 ego call.
        </span>
      </div>
    </article>

    <article class="panel" id="endgame">
      <h2>Endgame Priorities</h2>
      <ul>
        <li>Track hidden information revealed by failed challenges.</li>
        <li>Force awkward coin ranges before opponents can coup.</li>
        <li>Protect one stable line of truth while bluffing around it.</li>
        <li>When ahead, reduce variance. When behind, increase variance.</li>
      </ul>
    </article>

    <footer class="footer-actions">
      <button type="button" class="btn primary" on:click={close}>
        <Icon icon="mdi:keyboard-return" />
        Return to Game
      </button>
    </footer>
  </div>
</section>

<style>
  :global(:root) {
    --rules-bg-a: #060d1d;
    --rules-bg-b: #09142b;
    --rules-bg-c: #0d2141;
    --rules-card: rgba(9, 22, 43, 0.74);
    --rules-line: rgba(117, 199, 255, 0.34);
    --rules-line-soft: rgba(117, 199, 255, 0.16);
    --rules-text: #e8f4ff;
    --rules-dim: #a9c4df;
    --rules-accent: #70c8ff;
    --rules-accent-2: #46a9ff;
    --rules-warn: #ff9f70;
  }

  @supports (color: oklch(70% 0.12 240)) {
    :global(:root) {
      --rules-bg-a: oklch(13% 0.04 250);
      --rules-bg-b: oklch(16% 0.05 248);
      --rules-bg-c: oklch(22% 0.08 244);
      --rules-card: oklch(18% 0.04 248 / 0.72);
      --rules-line: oklch(79% 0.11 234 / 0.34);
      --rules-line-soft: oklch(79% 0.11 234 / 0.16);
      --rules-text: oklch(96% 0.02 245);
      --rules-dim: oklch(82% 0.04 240);
      --rules-accent: oklch(80% 0.12 232);
      --rules-accent-2: oklch(72% 0.14 245);
      --rules-warn: oklch(78% 0.14 55);
    }
  }

  .rules-shell {
    position: relative;
    min-height: 100%;
    height: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    color: var(--rules-text);
    background:
      radial-gradient(120% 90% at 6% 8%, rgba(62, 165, 255, 0.2), transparent 58%),
      radial-gradient(100% 80% at 94% 4%, rgba(45, 109, 255, 0.14), transparent 62%),
      linear-gradient(140deg, var(--rules-bg-a), var(--rules-bg-b) 48%, var(--rules-bg-c));
    opacity: 0;
    transform: translateY(16px) scale(0.992);
    transition:
      opacity 500ms var(--ease-smooth),
      transform 500ms var(--ease-smooth);
    isolation: isolate;
  }

  .rules-shell.visible {
    opacity: 1;
    transform: translateY(0) scale(1);
  }

  .fx {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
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
      radial-gradient(48rem 26rem at 82% 16%, rgba(80, 164, 255, 0.2), transparent 75%),
      radial-gradient(50rem 30rem at 14% 88%, rgba(78, 204, 255, 0.18), transparent 78%);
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

  .rules-wrap {
    position: relative;
    z-index: 1;
    width: min(1180px, 100%);
    margin: 0 auto;
    padding: clamp(1rem, 2.2vw, 2.2rem);
    display: grid;
    gap: clamp(0.92rem, 2vw, 1.4rem);
  }

  .card,
  .panel {
    border: 1px solid var(--rules-line);
    border-radius: 24px;
    background: var(--rules-card);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.08),
      0 18px 60px rgba(6, 18, 40, 0.48);
    overflow: visible;
  }

  .hero {
    padding: clamp(1.1rem, 3vw, 2.4rem);
    display: grid;
    gap: 1rem;
  }

  .hero-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.8rem;
    flex-wrap: wrap;
  }

  .eyebrow {
    margin: 0;
    color: var(--rules-accent);
    text-transform: uppercase;
    letter-spacing: 0.16em;
    font-family: var(--font-mono);
    font-size: 0.78rem;
  }

  h1 {
    margin: 0;
    font-family: var(--font-h);
    font-size: clamp(1.85rem, 5.4vw, 4rem);
    line-height: 1.04;
    letter-spacing: 0.01em;
    text-wrap: balance;
  }

  h1 span {
    display: block;
    color: var(--rules-accent);
    text-shadow: 0 0 26px rgba(96, 176, 255, 0.28);
  }

  .lede {
    margin: 0;
    color: var(--rules-dim);
    max-width: 76ch;
    font-size: clamp(1rem, 2.3vw, 1.14rem);
    line-height: 1.72;
  }

  .toc {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    gap: 0.5rem;
    padding-bottom: 0.28rem;
    scrollbar-width: thin;
  }

  .toc-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.52rem 0.82rem;
    border-radius: 999px;
    border: 1px solid var(--rules-line-soft);
    background: rgba(10, 24, 46, 0.42);
    color: var(--rules-text);
    font-family: var(--font-mono);
    font-size: 0.76rem;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    cursor: pointer;
    white-space: nowrap;
    transition:
      border-color 180ms ease,
      transform 180ms ease,
      background-color 180ms ease;
  }

  .toc-btn:hover {
    border-color: var(--rules-accent);
  }

  .toc-btn.active {
    border-color: var(--rules-accent);
    background: linear-gradient(120deg, rgba(66, 157, 255, 0.35), rgba(68, 195, 255, 0.26));
  }

  .btn {
    display: inline-flex;
    align-items: center;
    gap: 0.42rem;
    border-radius: 999px;
    border: 1px solid var(--rules-line);
    color: var(--rules-text);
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
    border-color: var(--rules-accent);
  }

  .btn.primary {
    background: linear-gradient(120deg, rgba(65, 146, 255, 0.42), rgba(67, 196, 255, 0.28));
  }

  .panel {
    padding: clamp(1rem, 2.3vw, 1.4rem);
    display: grid;
    gap: 0.86rem;
  }

  .panel h2 {
    margin: 0;
    font-family: var(--font-h);
    font-size: clamp(1.2rem, 3vw, 2rem);
    line-height: 1.16;
    color: var(--rules-text);
  }

  .panel h3 {
    margin: 0;
    font-family: var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-size: 0.82rem;
    color: var(--rules-accent);
  }

  .panel p,
  .panel li {
    margin: 0;
    color: var(--rules-dim);
    line-height: 1.64;
  }

  .panel ul,
  .panel ol {
    margin: 0;
    padding-left: 1.2rem;
    display: grid;
    gap: 0.5rem;
  }

  .split {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.9rem;
  }

  .split > div {
    border: 1px solid var(--rules-line-soft);
    border-radius: 14px;
    background: rgba(8, 20, 41, 0.42);
    padding: 0.9rem;
    display: grid;
    gap: 0.62rem;
  }

  .flow {
    padding: 0.9rem 0.9rem 0.9rem 1.5rem;
  }

  .action-table-wrap {
    overflow-x: auto;
    border: 1px solid var(--rules-line-soft);
    border-radius: 16px;
    background: rgba(8, 20, 41, 0.42);
  }

  .action-table {
    width: 100%;
    min-width: 720px;
    border-collapse: collapse;
    color: var(--rules-text);
  }

  .action-table th,
  .action-table td {
    padding: 0.9rem 0.85rem;
    border-bottom: 1px solid var(--rules-line-soft);
    vertical-align: top;
    text-align: left;
  }

  .action-table thead th {
    color: var(--rules-accent);
    font-size: 0.7rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    font-family: var(--font-mono);
    background: rgba(5, 15, 30, 0.6);
  }

  .action-table tbody th[scope="row"] {
    color: var(--rules-heading);
    font-family: var(--font-h);
    letter-spacing: 0.04em;
  }

  .action-table tbody td {
    line-height: 1.45;
    font-size: 0.9rem;
  }

  .action-table tbody tr:last-child th,
  .action-table tbody tr:last-child td {
    border-bottom: 0;
  }

  .counter-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.76rem;
  }

  .counter-card {
    border: 1px solid var(--rules-line-soft);
    border-radius: 14px;
    background: rgba(8, 20, 41, 0.42);
    padding: 0.86rem;
    display: grid;
    gap: 0.45rem;
  }

  .callout {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.5rem;
    align-items: start;
    border: 1px solid var(--rules-line-soft);
    border-radius: 12px;
    background: rgba(9, 23, 44, 0.5);
    padding: 0.7rem 0.82rem;
    color: var(--rules-text);
  }

  .callout.warn {
    border-color: rgba(255, 164, 112, 0.35);
  }

  .callout :global(svg) {
    color: var(--rules-accent);
    font-size: 1.05rem;
    margin-top: 0.12rem;
  }

  .callout.warn :global(svg) {
    color: var(--rules-warn);
  }

  .footer-actions {
    display: flex;
    justify-content: flex-end;
  }

  @supports (text-wrap: balance) {
    h1,
    .panel h2 {
      text-wrap: balance;
    }
  }

  @supports (background: color-mix(in oklab, white 60%, black)) {
    .toc-btn:hover,
    .btn:hover {
      background: color-mix(in oklab, var(--rules-card) 62%, var(--rules-accent) 16%);
    }

    .split > div,
    .flow,
    .action-table-wrap,
    .counter-card,
    .callout {
      border-color: color-mix(in oklab, var(--rules-accent) 32%, transparent);
    }
  }

  @supports not (background: color-mix(in oklab, white 60%, black)) {
    .toc-btn:hover,
    .btn:hover {
      background: rgba(61, 158, 255, 0.22);
    }
  }

  @media (max-width: 980px) {
    .split,
    .counter-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 720px) {
    .rules-wrap {
      padding: 0.9rem;
      gap: 0.9rem;
    }

    .btn {
      width: 100%;
      justify-content: center;
    }

    .footer-actions {
      justify-content: stretch;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .rules-shell,
    .fx-glow,
    .toc-btn,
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
