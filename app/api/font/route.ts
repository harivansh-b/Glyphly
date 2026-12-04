import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";

const execFileAsync = promisify(execFile);

export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("image");
  const characters = String(form.get("characters") || "").replace(/\s/g, "");
  if (!(file instanceof File) || !characters)
    return NextResponse.json(
      { error: "Upload a glyph sheet and provide its characters in order." },
      { status: 400 },
    );
  if (characters.length > 96)
    return NextResponse.json(
      { error: "Use at most 96 characters per glyph sheet." },
      { status: 400 },
    );
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "glyphly-"));
  const imagePath = path.join(workDir, "reference.png");
  const fontPath = path.join(workDir, "glyphly-recreation.ttf");
  try {
    await fs.writeFile(imagePath, Buffer.from(await file.arrayBuffer()));
    await execFileAsync(
      "python",
      [
        path.join(process.cwd(), "scripts", "generate_font.py"),
        "--image",
        imagePath,
        "--characters",
        characters,
        "--output",
        fontPath,
      ],
      { timeout: 30_000 },
    );
    const font = await fs.readFile(fontPath);
    return new Response(font, {
      headers: {
        "Content-Type": "font/ttf",
        "Content-Disposition": 'attachment; filename="glyphly-recreation.ttf"',
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Font generation failed.";
    return NextResponse.json({ error: message.slice(0, 500) }, { status: 422 });
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}
