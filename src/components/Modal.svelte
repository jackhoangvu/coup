<script>
  import { afterUpdate, createEventDispatcher, onDestroy, tick } from "svelte";

  export let open = false;
  export let label = "";
  export let closeOnBackdrop = true;

  const dispatch = createEventDispatcher();
  let dialog;
  let lastFocused = null;

  const FOCUSABLE = [
    "button:not([disabled])",
    "[href]",
    "input:not([disabled])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
  ].join(",");

  function getFocusable() {
    if (!dialog) return [];
    return [...dialog.querySelectorAll(FOCUSABLE)].filter(
      (node) => !node.hasAttribute("disabled") && node.getAttribute("aria-hidden") !== "true",
    );
  }

  async function syncDialogState() {
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialog.showModal();
        await tick();
      }

      const [first] = getFocusable();
      (first || dialog).focus();
      return;
    }

    if (dialog.open) dialog.close();
  }

  function handleKeydown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      dispatch("close");
      return;
    }

    if (event.key !== "Tab") return;

    const focusable = getFocusable();
    if (!focusable.length) {
      event.preventDefault();
      dialog?.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
      return;
    }

    if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleClick(event) {
    if (closeOnBackdrop && event.target === dialog) {
      dispatch("close");
    }
  }

  function handleClose() {
    if (lastFocused) lastFocused.focus();
  }

  function handleCancel(event) {
    event.preventDefault();
    dispatch("close");
  }

  afterUpdate(() => {
    void syncDialogState();
  });

  onDestroy(() => {
    if (dialog?.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  class="modal-shell"
  aria-label={label}
  on:click={handleClick}
  on:cancel={handleCancel}
  on:close={handleClose}
  on:keydown={handleKeydown}
>
  <slot />
</dialog>

<style>
  .modal-shell {
    padding: 0;
    border: 0;
    background: transparent;
    max-width: none;
    overflow: visible;
  }

  .modal-shell::backdrop {
    background: oklch(5% 0.02 255 / 0.88);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
  }
</style>
