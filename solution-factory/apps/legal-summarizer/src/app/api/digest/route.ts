import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function analyticBaseUrl() {
  const raw = (process.env.ANALYTIC_SERVICE_URL || "http://localhost:8000/api/v1/analyze")
    .trim()
    .replace(/\/+$/, "");
  const match = raw.match(/^(https?:\/\/[^/]+)(\/api\/v1)?/i);
  return match ? `${match[1]}${match[2] || "/api/v1"}` : "http://localhost:8000/api/v1";
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const documentId = body?.documentId;
  if (!documentId) {
    return NextResponse.json({ error: "Missing documentId" }, { status: 400 });
  }

  // Confirm the document belongs to the signed-in user before processing it.
  const { data: doc, error: docError } = await supabase
    .from("case_documents")
    .select("id")
    .eq("id", documentId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (docError) return NextResponse.json({ error: docError.message }, { status: 500 });
  if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 });

  try {
    const ingestUrl = `${analyticBaseUrl()}/ingest/process-document`;
    console.log(`📡 Triggering Ingestion for ${documentId} at ${ingestUrl}`);

    const response = await fetch(ingestUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        document_id: documentId,
        user_id: user.id,
      }),
    });

    const text = await response.text();
    if (!response.ok) {
      console.error("Ingestion Service Error:", response.status, text);
      return NextResponse.json({ error: "Ingestion service failed" }, { status: 502 });
    }

    let data: any = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    return NextResponse.json(data);
  } catch (error: any) {
    console.error("Ingestion Proxy Error:", error);
    return NextResponse.json({ error: error.message || "Ingestion request failed" }, { status: 500 });
  }
}
