import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const { query, caseId, includeGeneralKnowledge } = await request.json();

  if (!query || !caseId) {
    return new NextResponse("Missing query or caseId", { status: 400 });
  }

  try {
    // Force trailing slash to prevent 307 redirects from the FastAPI route
    const analyticServiceUrl = (process.env.ANALYTIC_SERVICE_URL || "http://localhost:8000/api/v1/analyze")
      .trim()
      .replace(/\/+$/, "") + "/";

    const response = await fetch(analyticServiceUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        case_id: caseId,
        user_id: user.id,
        include_general_knowledge: includeGeneralKnowledge || false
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
    return NextResponse.json(data);

  } catch (error: any) {
    console.error("Hub Analyze Error:", error);
    return new NextResponse(JSON.stringify({ error: error.message }), { status: 500 });
  }
}
