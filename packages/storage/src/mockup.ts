type Guide = {
  role: string;
  note: string;
  width?: number;
  height?: number;
  slot?: number;
};
export type ProjectBrief = {
  revision: number;
  hardware: "auto" | "apple" | "neutral";
  notes: string;
  portfolio: boolean;
  realAssets: boolean;
  series: boolean;
};
export const emptyBrief: ProjectBrief = {
  revision: 0,
  hardware: "auto",
  notes: "",
  portfolio: false,
  realAssets: false,
  series: false,
};
export const skills = [
  {
    key: "portfolio",
    name: "Portfolio framing",
    detail: "Leave crop room for a 64:45 cover and 16:9 preview.",
    rule: "Compose a 64:45 portfolio cover. Keep the subject inside the centred 16:9 crop with breathing room at the edges.",
  },
  {
    key: "realAssets",
    name: "Original artwork",
    detail: "Reserve space for real screens, labels and logos.",
    rule: "Leave surfaces for client artwork blank. Do not invent lettering, logos, interface text or prices. Allow clean placement of the supplied artwork.",
  },
  {
    key: "series",
    name: "Matched series",
    detail: "Carry light, lens and finish across linked shots.",
    rule: "Match camera height, focal length, shadow direction, palette and grain to the approved visual guide when supplied. Vary only what this shot requests.",
  },
] as const;

export function appleEnabled(p: ProjectBrief) {
  return (
    p.hardware === "apple" ||
    (p.hardware === "auto" &&
      /\bapple (?:only |product )?(?:devices?|hardware|mock[ -]?ups?|products?)\b/i.test(
        p.notes,
      ) &&
      !/\b(?:no|avoid|without|non-?)\s*apple\b/i.test(p.notes))
  );
}
const devices = [
  {
    label: "iPhone",
    pattern:
      /\b(?:iphones?\w*|smartphones?|phones?|mobile(?:s| devices?| screens?| mockups?)?|ios handset)\b/i,
    rule: "A contemporary iPhone with a flat metal frame, soft corner radii and edge-to-edge glass. Float one compact pill-shaped Dynamic Island inside the top centre of the display. Reserve space above navigation and extend the page background behind the status area. No black bars.",
  },
  {
    label: "iPad",
    pattern: /\b(?:ipads?|tablets?)\b/i,
    rule: "An iPad Pro with a slim flat aluminium enclosure, evenly spaced rounded display corners, a uniform black bezel and a discreet landscape camera in the long bezel. No home button or floating cutout.",
  },
  {
    label: "MacBook",
    pattern: /\b(?:macbooks?|laptops?|notebooks?)\b/i,
    rule: "A MacBook Pro with a thin aluminium lid, rounded top display corners, a centred camera notch, black inset keyboard, large centred trackpad and a convincing hinge. Preserve clearance above the page.",
  },
  {
    label: "Studio Display",
    pattern:
      /\b(?:monitors?|desktop displays?|studio displays?|desktop mockups?)\b/i,
    rule: "An Apple Studio Display with a 16:9 panel, square display corners, an even black border, slim aluminium sides and a centred flat aluminium pedestal. No chin, keyboard or display cutout.",
  },
];
export function shotDirection(
  project: ProjectBrief,
  prompt: string,
  guides: Guide[],
) {
  const text = [prompt, ...guides.map((g) => g.note)].join(" ");
  const screen = guides.some((g) => g.role === "Screen");
  const found = devices.filter((d) => d.pattern.test(text));
  const other =
    /\b(?:android|(?:google )?pixel (?:phone|[0-9]+)|samsung|galaxy|thinkpad|dell|surface pro|windows laptop|crt|retro|vintage|imac|iphone se|iphone (?:[4-9]|1[0-3])|no dynamic island|no apple|non-apple)\b/i.test(
      text,
    );
  const apple = appleEnabled(project) && !other;
  const scene =
    screen ||
    /\b(mock[ -]?ups?|device frame|phone frame|blank (screen|display|glass)|product render)\b/i.test(
      text,
    );
  const deviceShot =
    scene ||
    (found.length > 0 &&
      apple &&
      !/\b(?:taken|shot|filmed|captured) (?:with|on|using)\b/i.test(text));
  const screens = guides.filter(
    (g) => g.role === "Screen" && g.width && g.height,
  );
  const ratio =
    screens.length === 1 ? screens[0].height! / screens[0].width! : 0;
  if (apple && !found.length && ratio >= 1.9 && ratio <= 2.35)
    found.push(devices[0]);
  const phone = found.includes(devices[0]);
  const details: string[] = [];
  const checks: string[] = [];
  if (deviceShot) {
    if (
      scene &&
      (screen ||
        found.length ||
        /\b(?:device|display|screen|glass|imac|crt)\b/i.test(text))
    )
      details.push(
        "For device mockups, follow the requested model and perspective. Show all four display corners. Match the screen aspect ratio. Leave the glass blank for local placement.",
      );
    if (project.hardware === "neutral" && found.length && !other)
      details.push(
        "Use unbranded hardware with no logos or brand-specific cutouts.",
      );
    if (apple) {
      if (found.length) details.push(...found.map((d) => d.rule));
      else if (screen || /\bdevice mockups?\b/i.test(text))
        details.push(
          "Use only Apple hardware for any requested device. Match the reference proportions. Do not add extra devices.",
        );
    }
    if (phone && !other) {
      details.push(
        "Use a thin, even bezel. Top and bottom must match the side thickness, with no extra forehead or chin. Match the display corner radius to the housing.",
      );
      if (!apple && project.hardware !== "neutral")
        details.push(
          "For a modern iPhone, float one compact Dynamic Island inside the display. Reserve space above navigation and extend the page background behind the status area. No black bars.",
        );
      checks.push(
        "Check the top safe area and compare all four bezel widths at full size.",
      );
    }
    if (details.length && scene)
      checks.push(
        "Inspect the glass corners and contact shadow before placing artwork.",
      );
  }
  if (screen && found.length === 1 && ratio) {
    const target = [19.5 / 9, 3 / 4, 10 / 16, 9 / 16][
      devices.indexOf(found[0])
    ];
    if (
      Math.abs(ratio / target - 1) > 0.12 &&
      (devices.indexOf(found[0]) >= 2 ||
        Math.abs(1 / ratio / target - 1) > 0.12)
    )
      checks.push(
        "Check the " +
          screens[0].width +
          " × " +
          screens[0].height +
          " screen against the " +
          (apple ? found[0].label : "selected device") +
          " glass. Use Fit or recapture the viewport instead of stretching.",
      );
  }
  if (screen)
    checks.push(
      "Reuse the original screenshot. Check navigation, prices and cropping after placement.",
    );
  if (project.portfolio)
    checks.push("Check both 64:45 and 16:9 crops before export.");
  if (project.realAssets)
    checks.push(
      "Compare lettering, brand marks and product details with the originals.",
    );
  if (project.series)
    checks.push(
      "Compare the light direction and finish against the approved reference.",
    );
  const direction = [
    project.notes
      .replace(
        /^(?:use |keep )?(?:all |only )?apple (?:only |product )?(?:devices?|hardware|mock[ -]?ups?|products?)(?: only)?[.!]?\s*$/gim,
        "",
      )
      .trim(),
    ...skills.filter((s) => project[s.key]).map((s) => s.rule),
    ...details,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    direction,
    checks,
    devices: deviceShot && apple ? found.map((d) => d.label) : [],
  };
}
export type ShotDirection = ReturnType<typeof shotDirection>;
export function mockupDirection(prompt: string, guides: Guide[]) {
  return shotDirection(emptyBrief, prompt, guides).direction;
}
