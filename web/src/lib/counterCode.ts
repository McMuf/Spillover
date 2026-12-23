/**
 * The site code in a GoatCounter setting, however it was pasted: "mysite", "MySite " or
 * "https://mysite.goatcounter.com/". Empty when nothing is set, null when it cannot be a code.
 */
export function counterCode(setting: string | undefined): string | null {
  const text = (setting ?? "").trim().toLowerCase();
  const code = text.replace(/^https?:\/\//, "").replace(/\.goatcounter\.com(\/.*)?$/, "");
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?)?$/.test(code) ? code : null;
}
