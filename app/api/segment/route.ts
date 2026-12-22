import { errorResponse, readForm, readImage } from "@/lib/requests";
import type { Sheet } from "@/lib/types";
import { runWorker } from "@/lib/worker";

export async function POST(request: Request) {
  try {
    const image = await readImage(await readForm(request));
    return Response.json(await runWorker<Sheet>({ op: "segment", image }));
  } catch (error) {
    return errorResponse(error);
  }
}
