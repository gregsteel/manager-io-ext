const DEFAULT_ACCENT = "#0d6e6e";

/**
 * Per-deployment branding, read at request time so one image serves every
 * organisation. ORG_NAME labels the app; THEME_COLOR (#rrggbb, dark enough for
 * white text) replaces the accent colour.
 */
export function getBrand() {
  const orgName = process.env.ORG_NAME?.trim() ?? "";
  const colour = process.env.THEME_COLOR?.trim() ?? "";
  const themeColor = /^#[0-9a-f]{6}$/i.test(colour) ? colour : null;

  return {
    orgName,
    appName: orgName ? `${orgName} Receipts` : "Receipts",
    initial: (orgName[0] ?? "R").toUpperCase(),
    themeColor,
    accent: themeColor ?? DEFAULT_ACCENT,
  };
}
