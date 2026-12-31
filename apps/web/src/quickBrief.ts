import type { Guide } from "./References.tsx";
export function normalizeMentions(text: string) {
  const names = ["one", "two", "three", "four", "five"];
  return text.replace(
    /@(?:image\s*)?(one|two|three|four|five|\d+)\b/gi,
    (_, n: string) => "@" + (Number(n) || names.indexOf(n.toLowerCase()) + 1),
  );
}
export function connectGuides(previous: Guide[], ids: string[]) {
  const guides = [...previous];
  for (const id of ids) {
    if (guides.some((g) => g.id === id)) continue;
    const slot = [1, 2, 3, 4, 5].find((s) => !guides.some((r) => r.slot === s));
    if (!slot) break;
    guides.push({ slot, id, role: "Guide", note: "" });
  }
  return guides;
}
export function directed(guides: Guide[], prompt: string) {
  const parts = normalizeMentions(prompt).split(/(@\d+\b)/);
  return guides.map((g) => {
    if (g.role !== "Guide") return g;
    const fragments = parts
      .flatMap((part, i) =>
        part === "@" + g.slot ? [parts[i + 1]?.trim()] : [],
      )
      .filter(Boolean);
    return { ...g, note: fragments.join(" ").slice(0, 240) };
  });
}
