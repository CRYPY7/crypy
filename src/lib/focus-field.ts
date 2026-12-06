/**
 * Moves focus to a form field after a failed "Next" or submit. When the field isn't on screen (a list with no rows
 * left, another tab of a picker), its error message (`<id>-error`) takes focus instead, so the keyboard and screen
 * reader land where the problem is described rather than staying on the button. Runs after the next paint, once
 * the error that the same click revealed is on the page.
 */
export function focusField(id: string): void {
  requestAnimationFrame(() => {
    const field = document.getElementById(id);
    if (field) {
      field.focus();
      return;
    }
    const error = document.getElementById(`${id}-error`);
    if (!error) return;
    if (!error.hasAttribute("tabindex")) error.setAttribute("tabindex", "-1");
    error.focus();
  });
}
