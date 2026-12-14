type Open = (url: string, target: string, features: string) => unknown;

/**
 * A row that opens a page: a plain click navigates in place; Ctrl/Cmd or a middle click opens a new
 * tab, as a link would. Clicks that end a text selection do nothing, so a number can be copied.
 */
export function openRow(
  event: { ctrlKey: boolean; metaKey: boolean; shiftKey?: boolean; button: number },
  href: string,
  push: (href: string) => void,
  open: Open = (...args) => window.open(...args),
): void {
  if (typeof window !== "undefined" && window.getSelection?.()?.toString()) return;

  if (event.ctrlKey || event.metaKey || event.button === 1) {
    open(href, "_blank", "noopener");
    return;
  }

  push(href);
}
