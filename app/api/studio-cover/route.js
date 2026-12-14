import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function POST(req) {
  try {
    const { imageUrl, requestId } = await req.json();
    if (!imageUrl) {
      return NextResponse.json({ error: "Missing imageUrl" }, { status: 400 });
    }

    const apiKey = (process.env.PHOTOROOM_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json({ url: imageUrl, enhanced: false, reason: "no_key" });
    }

    const imgRes = await fetch(imageUrl);
    if (!imgRes.ok) {
      return NextResponse.json({ url: imageUrl, enhanced: false, reason: "fetch_failed" });
    }
    const imgBlob = await imgRes.blob();

    const formData = new FormData();
    formData.append("imageFile", imgBlob, "book.jpg");
    formData.append("background.color", "F2F6F4");
    formData.append("shadow.mode", "ai.soft");
    formData.append("padding", "0.12");
    formData.append("outputSize", "600x800");
    formData.append("export.format", "jpg");

    const prRes = await fetch("https://image-api.photoroom.com/v2/edit", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
      },
      body: formData,
    });

    if (!prRes.ok) {
      return NextResponse.json({ url: imageUrl, enhanced: false, reason: "api_limit_or_error" });
    }

    const studioBuffer = await prRes.arrayBuffer();

    const filePath = `catalog-polished/${requestId || "book"}-${Date.now()}.jpg`;
    const { error: upErr } = await supabase.storage
      .from("sell-submissions")
      .upload(filePath, studioBuffer, {
        contentType: "image/jpeg",
        upsert: true,
      });

    if (upErr) {
      return NextResponse.json({ url: imageUrl, enhanced: false, reason: "storage_upload_failed" });
    }

    const { data: pub } = supabase.storage.from("sell-submissions").getPublicUrl(filePath);
    return NextResponse.json({ url: pub.publicUrl, enhanced: true });
  } catch (err) {
    return NextResponse.json({ url: null, enhanced: false, error: err.message }, { status: 500 });
  }
}
