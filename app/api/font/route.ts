import { errorResponse, readForm, readImage, RequestError } from "@/lib/requests";
import type { FontItem, Sheet } from "@/lib/types";
import { runWorker } from "@/lib/worker";

function parseItems(raw: string): FontItem[] {
  let items: unknown;
  try {
    items = JSON.parse(raw);
  } catch {
    throw new RequestError("The letter list is not valid JSON.", 400);
  }
  const valid =
    Array.isArray(items) &&
    items.length > 0 &&
    items.length <= 200 &&
    items.every(
      (item) =>
        typeof item?.char === "string" &&
        Array.from(item.char).length === 1 &&
        Array.isArray(item.shapes) &&
        item.shapes.every(Number.isInteger),
    );
  if (!valid) throw new RequestError("Each letter needs one character and its shapes.", 400);
  return items as FontItem[];
}

export async function POST(request: Request) {
  try {
    const form = await readForm(request);
    const image = await readImage(form);
    const raw = form.get("items");
    let items: FontItem[];
    if (typeof raw === "string") {
      items = parseItems(raw);
    } else {
      const characters = Array.from(String(form.get("characters") || "").replace(/\s/g, ""));
      if (!characters.length) throw new RequestError("Type the characters in the photo, in order.", 400);
      const sheet = await runWorker<Sheet>({ op: "segment", image });
      if (sheet.shapes.length !== characters.length)
        throw new RequestError(
          `Found ${sheet.shapes.length} letters in the photo but got ${characters.length} characters.`,
          422,
        );
      items = characters.map((char, index) => ({ char, shapes: [index] }));
    }
    const { font } = await runWorker<{ font: string }>({
      op: "build",
      image,
      items,
      name: String(form.get("name") || "").slice(0, 80),
      spacing: Number(form.get("spacing")) || 0,
    });
    return new Response(Buffer.from(font, "base64"), {
      headers: {
        "Content-Type": "font/ttf",
        "Content-Disposition": 'attachment; filename="glyphly.ttf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
