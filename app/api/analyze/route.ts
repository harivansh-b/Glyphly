import { NextResponse } from "next/server";

const schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    suggestedText: { type: "string" },
    style: { type: "string", enum: ["serif", "sans", "mono", "display"] },
    weight: { type: "integer", minimum: 100, maximum: 900 },
    tracking: { type: "integer", minimum: -4, maximum: 28 },
    slant: { type: "integer", minimum: -12, maximum: 12 },
    dominantColor: { type: "string" },
    summary: { type: "string" },
  },
  required: [
    "suggestedText",
    "style",
    "weight",
    "tracking",
    "slant",
    "dominantColor",
    "summary",
  ],
};

export async function POST(request: Request) {
  if (!process.env.OPENAI_API_KEY)
    return NextResponse.json(
      {
        error:
          "AI analysis is not configured. Add OPENAI_API_KEY to the environment.",
      },
      { status: 503 },
    );
  try {
    const { image } = await request.json();
    if (typeof image !== "string" || !image.startsWith("data:image/"))
      return NextResponse.json(
        { error: "A base64 image data URL is required." },
        { status: 400 },
      );
    if (image.length > 10_000_000)
      return NextResponse.json(
        { error: "Image is too large. Use an image smaller than 7.5 MB." },
        { status: 413 },
      );
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_VISION_MODEL || "gpt-4.1-mini",
        store: false,
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: "Analyze this lettering reference for a typography recreation tool. Read the visible word if possible, estimate the closest style controls, identify the dominant ink color as a hex value, and keep the summary concise.",
              },
              { type: "input_image", image_url: image, detail: "high" },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "lettering_analysis",
            strict: true,
            schema,
          },
        },
      }),
    });
    if (!response.ok)
      return NextResponse.json(
        { error: "The image analysis service returned an error." },
        { status: 502 },
      );
    const result = await response.json();
    if (!result.output_text)
      return NextResponse.json(
        { error: "The image analysis returned no result." },
        { status: 502 },
      );
    return NextResponse.json(JSON.parse(result.output_text));
  } catch {
    return NextResponse.json(
      { error: "Unable to analyze this image." },
      { status: 500 },
    );
  }
}
