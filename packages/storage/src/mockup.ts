type Guide = { role: string; note: string };

export function mockupDirection(prompt: string, guides: Guide[]) {
  const text = [prompt, ...guides.map((guide) => guide.note)].join(" ");
  const phone =
    /\b(iphone\w*|smartphones?|phones?|mobile (?:device|screen|mockups?)|iOS handset)\b/i.test(
      text,
    );
  const screen = guides.some((guide) => guide.role === "Screen");
  if (
    !screen &&
    !/\b(mock[ -]?ups?|device frame|phone frame|blank (screen|display)|product render)\b/i.test(
      text,
    )
  )
    return "";
  return [
    "For device mockups, follow the requested model and perspective. Show all four display corners. Match the screen aspect ratio. Leave the glass blank for local placement.",
    phone
      ? "Use a thin, even bezel. Top and bottom must match the side thickness, with no extra forehead or chin. Match the display corner radius to the housing. For a modern iPhone, float one compact Dynamic Island inside the display. Reserve space above navigation and extend the page background behind the status area. No black bars."
      : "Use realistic edge spacing and hardware cutouts appropriate to the device.",
  ].join(" ");
}
