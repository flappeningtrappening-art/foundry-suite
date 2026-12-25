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

  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const { caseId, documentIds } = await request.json();

  if (!caseId || !documentIds || documentIds.length < 2) {
    return new NextResponse("Missing caseId or at least two documentIds", { status: 400 });
  }

  try {
    const analyticServiceUrl = `${analyticBaseUrl()}/contradictions/`;
    
    const response = await fetch(analyticServiceUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        case_id: caseId,
        user_id: user.id,
        document_ids: documentIds,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      let detail: any = errorText;
      try {
        detail = JSON.parse(errorText).detail || errorText;
      } catch {
        // keep raw text
      }
      throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
    }

    const data = await response.json();

    return NextResponse.json({ 
      analysis: data.report, 
      sources: data.citations 
    });

  } catch (error: any) {
    console.error("Contradiction Engine Error:", error);
    return new NextResponse(JSON.stringify({ error: error.message }), { status: 500 });
  }
}
