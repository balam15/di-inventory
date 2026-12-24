import { NextResponse } from "next/server";
import { guard } from "@/lib/auth";
import { loadConfig } from "@/lib/config";
import { s3Put } from "@/lib/s3";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const g = await guard("Editor");
  if (!g.ok) return g.res;

  const cfg = await loadConfig();
  if (!cfg.s3.enabled || !cfg.s3.bucket) {
    return NextResponse.json({ ok: false, message: "S3 is not enabled/configured in Settings." }, { status: 400 });
  }

  const form = await req.formData();
  const file = form.get("file");
  const scope = String(form.get("scope") || "files"); // e.g. ssl/cert
  const recordId = String(form.get("recordId") || "record");
  if (!(file instanceof File)) {
    return NextResponse.json({ ok: false, message: "No file provided." }, { status: 400 });
  }
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ ok: false, message: "File exceeds 10 MB limit." }, { status: 400 });
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const key = [cfg.s3.prefix || "di-inventory", scope, recordId, `${Date.now()}-${safeName}`].join("/");
  const buf = Buffer.from(await file.arrayBuffer());
  const result = await s3Put(cfg.s3, key, buf, file.type || "application/octet-stream");
  if (!result.ok) return NextResponse.json(result, { status: 502 });

  return NextResponse.json({
    ok: true,
    objectKey: key,
    name: file.name,
    size: file.size,
    bucket: cfg.s3.bucket,
    status: "Uploaded to S3",
  });
}
