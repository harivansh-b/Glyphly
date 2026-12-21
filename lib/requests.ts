export const MAX_UPLOAD = 7.5 * 1024 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/webp"];

export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function readForm(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > MAX_UPLOAD + 100_000)
    throw new RequestError("That photo is over 7.5 MB. Use a smaller one.", 413);
  try {
    return await request.formData();
  } catch {
    throw new RequestError("Send the photo as multipart form data.", 400);
  }
}

export async function readImage(form: FormData) {
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) throw new RequestError("Add a photo first.", 400);
  if (!TYPES.includes(file.type)) throw new RequestError("Use a PNG, JPG or WebP photo.", 415);
  if (file.size > MAX_UPLOAD) throw new RequestError("That photo is over 7.5 MB. Use a smaller one.", 413);
  return Buffer.from(await file.arrayBuffer()).toString("base64");
}

export function errorResponse(error: unknown) {
  if (error instanceof RequestError) return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof Error && error.name === "UserError")
    return Response.json({ error: error.message }, { status: 422 });
  console.error("glyphly:", error);
  return Response.json({ error: "Something went wrong on our side. Try again." }, { status: 500 });
}
