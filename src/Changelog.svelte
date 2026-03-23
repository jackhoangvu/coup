<script>
  import { createEventDispatcher } from "svelte";

  const dispatch = createEventDispatcher();

  const entries = [
    {
      date: "2026-03-14",
      title: "Security and Architecture Hardening",
      items: [
        "Guarded room joins and presence writes with membership checks.",
        "Added action IDs and stale-action protection in transaction flow.",
        "Moved chat and logs to capped collections for better scale.",
      ],
    },
    {
      date: "2026-03-14",
      title: "Build and Tooling",
      items: [
        "Router shell restored through App.svelte.",
        "Added production metadata and deployment guardrails.",
      ],
    },
  ];
</script>

<section class="changelog" aria-label="Changelog">
  <header class="head">
    <h1>Changelog</h1>
    <button type="button" on:click={() => dispatch("close")} aria-label="Close changelog">
      Close
    </button>
  </header>

  {#each entries as entry (`${entry.date}-${entry.title}`)}
    <article class="entry">
      <p class="date">{entry.date}</p>
      <h2>{entry.title}</h2>
      <ul>
        {#each entry.items as item (item)}
          <li>{item}</li>
        {/each}
      </ul>
    </article>
  {/each}
</section>

<style>
  .changelog {
    max-width: 900px;
    margin: 0 auto;
    padding: 1.25rem;
    color: var(--txt-pure);
    display: grid;
    gap: 1rem;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1rem;
  }

  .head button {
    background: linear-gradient(
      145deg,
      oklch(20% 0.06 242 / 0.72),
      oklch(14% 0.04 250 / 0.78)
    );
    color: oklch(92% 0.03 242);
    border: 1px solid color-mix(in oklab, var(--ambient) 52%, transparent);
    border-radius: 999px;
    padding: 0.45rem 0.85rem;
    cursor: pointer;
    transition: transform 180ms ease, box-shadow 220ms ease, filter 220ms ease;
    box-shadow: 0 8px 24px oklch(0% 0 0 / 0.5);
  }

  .head button:hover {
    transform: translateY(-1px);
    filter: brightness(1.06);
    box-shadow: 0 0 0 1px oklch(82% 0.11 232 / 0.35), 0 10px 30px oklch(0% 0 0 / 0.55),
      0 0 26px oklch(74% 0.11 232 / 0.22);
  }

  .entry {
    border: 1px solid color-mix(in oklab, var(--ambient) 36%, transparent);
    border-radius: 14px;
    padding: 1rem;
    margin-bottom: 1rem;
    background: linear-gradient(
      160deg,
      oklch(16% 0.05 248 / 0.8),
      oklch(12% 0.03 250 / 0.84)
    );
    box-shadow: 0 16px 42px oklch(0% 0 0 / 0.56);
    transition: transform 220ms ease, border-color 220ms ease, box-shadow 220ms ease;
  }

  .entry:hover {
    transform: translateY(-2px);
    border-color: color-mix(in oklab, var(--ambient) 60%, transparent);
    box-shadow: 0 22px 48px oklch(0% 0 0 / 0.62), 0 0 30px oklch(74% 0.11 232 / 0.16);
  }

  .date {
    opacity: 0.8;
    margin: 0 0 0.35rem;
  }

  h2 {
    margin: 0 0 0.75rem;
  }

  ul {
    margin: 0;
    padding-left: 1.1rem;
  }
</style>
