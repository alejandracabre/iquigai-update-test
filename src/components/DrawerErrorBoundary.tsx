"use client";

import { Component, type ReactNode } from "react";

export const DRAWER_ERROR_TEXT = "Something went wrong. Saved changes are safe. Unsaved edits in this card may be lost.";

// If anything in the card window fails while drawing, show a plain message
// with Reload and Close instead of a raw React error.
export class DrawerErrorBoundary extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Card window error", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
        <div role="alertdialog" aria-modal="true" aria-labelledby="drawer-error-text" className="flex max-w-sm flex-col gap-3 rounded-[12px] bg-card p-5 shadow-paper">
          <p id="drawer-error-text" className="text-sm text-ink">
            {DRAWER_ERROR_TEXT}
          </p>
          <div className="flex gap-3">
            <button type="button" className="cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent" onClick={() => window.location.reload()}>
              Reload
            </button>
            <button type="button" className="cursor-pointer px-2 text-sm text-ink-muted" onClick={this.props.onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }
}
