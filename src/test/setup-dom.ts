import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest runs without globals here, so Testing Library can't register its own
// automatic cleanup. Unmount rendered components after every test instead.
afterEach(() => {
  cleanup();
});

/**
 * jsdom limitation: user-event's upload() can only replace `input.files` on the
 * JavaScript side; jsdom's internal file list stays empty, so `new FormData(form)`
 * sends an empty file. In a browser, FormData sees the chosen file. Make
 * FormData read `input.files` so form actions receive what the user picked.
 */
class FormDataWithPickedFiles extends FormData {
  constructor(form?: HTMLFormElement, submitter?: HTMLElement | null) {
    super(form, submitter);
    if (!form) return;
    const fileInputs = form.querySelectorAll<HTMLInputElement>(
      'input[type="file"][name]',
    );
    for (const input of fileInputs) {
      if (!input.files?.length || input.disabled) continue;
      this.delete(input.name);
      for (const file of input.files) this.append(input.name, file);
    }
  }
}

globalThis.FormData = FormDataWithPickedFiles;
