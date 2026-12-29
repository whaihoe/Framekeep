import { z } from "zod";
const revision = z.strictObject({
  id: z.string().min(1),
  title: z.string().min(1),
  parents: z.array(z.string()).max(2),
});
export const graph = z.array(revision).superRefine((nodes, ctx) => {
  const seen = new Set<string>();
  for (const [index, node] of nodes.entries()) {
    if (
      seen.has(node.id) ||
      new Set(node.parents).size !== node.parents.length ||
      node.parents.some((id) => !seen.has(id))
    ) {
      ctx.addIssue({
        code: "custom",
        path: [index],
        message: "Require unique IDs and distinct earlier parents",
      });
    }
    seen.add(node.id);
  }
});
