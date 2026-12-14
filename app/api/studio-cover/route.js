import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function POST(req) {
  try {
    const { imageUrl, requestId } = await req.json();
    if (!imageUrl) {
      return NextResponse.json({ error: "Missing imageUrl" }, { status: 400 });
    }

    const apiKey = (process.env.OPENAI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json({ error: "OPENAI_API_KEY missing in Vercel" }, { status: 500 });
    }

    const imgRes = await fetch(imageUrl);
    if (!imgRes.ok) {
      return NextResponse.json({ error: "Could not load original cover image" }, { status: 400 });
    }
    const imgBlob = await imgRes.blob();

    const prompt =
      "Professional e-commerce studio product photograph of this exact book cover. " +
      "Keep the exact title, author name, typography, illustrations, colors, and cover layout identical to the reference image. " +
      "Straighten the book into a clean, centered, upright front-facing angle (3:4 portrait framing) standing slightly angled on a minimal matte pale sage-mint studio surface (#E9F2EE) with a soft natural contact shadow beneath it. " +
      "Remove any hands, fingers, floor, table clutter, glare, harsh reflections, shadows, or surface marks so the book looks crisp, evenly lit, and uniform with a clean e-commerce catalog.";

    const fd = new FormData();
    fd.append("model", "gpt-image-1");
    fd.append("image", imgBlob, "book.jpg");
    fd.append("prompt", prompt);
    fd.append("size", "1024x1536");
    fd.append("quality", "medium");

    const aiRes = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: fd,
    });

    const aiJson = await aiRes.json();
    if (!aiRes.ok || !aiJson?.data?.[0]?.b64_json) {
      return NextResponse.json(
        { error: aiJson?.error?.message || "Studio generation failed" },
        { status: 500 }
      );
    }

    const studioBuffer = Buffer.from(aiJson.data[0].b64_json, "base64");
    const filePath = `catalog-polished/${requestId || "book"}-${Date.now()}.jpg`;

    const { error: upErr } = await supabase.storage
      .from("sell-submissions")
      .upload(filePath, studioBuffer, { contentType: "image/jpeg", upsert: true });

    if (upErr) {
      return NextResponse.json({ error: upErr.message }, { status: 500 });
    }

    const { data: pub } = supabase.storage.from("sell-submissions").getPublicUrl(filePath);
    return NextResponse.json({ url: pub.publicUrl, enhanced: true });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
