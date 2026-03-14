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

  {#each entries as entry}
    <article class="entry">
      <p class="date">{entry.date}</p>
      <h2>{entry.title}</h2>
      <ul>
        {#each entry.items as item}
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
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1rem;
  }

  .head button {
    background: transparent;
    color: var(--gold-main);
    border: 1px solid color-mix(in oklab, var(--gold-main) 45%, transparent);
    border-radius: 999px;
    padding: 0.45rem 0.85rem;
    cursor: pointer;
  }

  .entry {
    border: 1px solid color-mix(in oklab, var(--gold-main) 30%, transparent);
    border-radius: 14px;
    padding: 1rem;
    margin-bottom: 1rem;
    background: color-mix(in oklab, var(--void-glass) 80%, transparent);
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
