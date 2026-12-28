import { edit } from "../../../../lib/heap-api";
export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return edit(req, (await ctx.params).id);
}
