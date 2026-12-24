/**
 * Put words on the clipboard. `html` is the same words with their italics, for pasting into a document;
 * a text box takes the plain ones. Where the browser refuses, the words are shown so they can be copied
 * by hand, and this answers false.
 */
export async function copyWords(text: string, html: string | null = null): Promise<boolean> {
  if (html !== null && typeof ClipboardItem !== "undefined") {
    try {
      const as = (type: string, body: string) => ({ [type]: new Blob([body], { type }) });
      await navigator.clipboard.write([new ClipboardItem({ ...as("text/plain", text), ...as("text/html", html) })]);
      return true;
    } catch {
      // Some browsers copy only plain text.
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.prompt("Copy this:", text);
    return false;
  }
}

/** Hand the browser a file made on this page. */
export function saveFile(name: string, text: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
