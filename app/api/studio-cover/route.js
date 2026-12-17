import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function POST(req) {
  try {
    const apiKey = (process.env.OPENAI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json({ error: "OPENAI_API_KEY is not configured" }, { status: 500 });
    }

    const contentType = req.headers.get("content-type") || "";
    let imgBlob = null;
    let requestId = "book";
    let returnBase64 = false;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("image");
      requestId = String(form.get("requestId") || "book");
      returnBase64 = form.get("returnBase64") === "true";
      if (file && typeof file.arrayBuffer === "function") {
        imgBlob = file;
      } else {
        const imageUrl = String(form.get("imageUrl") || "");
        if (!imageUrl) {
          return NextResponse.json({ error: "Missing image or imageUrl" }, { status: 400 });
        }
        const imgRes = await fetch(imageUrl);
        if (!imgRes.ok) {
          return NextResponse.json({ error: "Could not load original cover image" }, { status: 400 });
        }
        imgBlob = await imgRes.blob();
      }
    } else {
      const body = await req.json();
      const { imageUrl } = body;
      requestId = body.requestId || "book";
      returnBase64 = Boolean(body.returnBase64);
      if (!imageUrl) {
        return NextResponse.json({ error: "Missing imageUrl" }, { status: 400 });
      }
      const imgRes = await fetch(imageUrl);
      if (!imgRes.ok) {
        return NextResponse.json({ error: "Could not load original cover image" }, { status: 400 });
      }
      imgBlob = await imgRes.blob();
    }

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

    const b64_json = aiJson.data[0].b64_json;
    if (returnBase64) {
      return NextResponse.json({ b64_json, enhanced: true });
    }

    const studioBuffer = Buffer.from(b64_json, "base64");
    const filePath = `catalog-polished/${requestId}-${Date.now()}.jpg`;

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
