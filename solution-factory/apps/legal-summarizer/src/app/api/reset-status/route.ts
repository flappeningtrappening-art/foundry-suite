import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const body = await request.json().catch(() => ({} as any));

  // Delete only the signed-in user's documents that are stuck in "indexing".
  let query = supabase
    .from("case_documents")
    .delete()
    .eq("user_id", user.id)
    .eq("metadata->>status", "indexing");

  if (body?.caseId) {
    query = query.eq("case_id", body.caseId);
  }

  const { error } = await query;

  if (error) {
    return new NextResponse(JSON.stringify({ error: error.message }), { status: 500 });
  }

  return NextResponse.json({ success: true, message: "Cleared stuck uploads." });
}
