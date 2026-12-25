import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { documentId } = await request.json().catch(() => ({} as any));

  if (!documentId) return NextResponse.json({ error: "Missing ID" }, { status: 400 });

  const { data: doc } = await supabase
    .from("case_documents")
    .select("id, storage_path")
    .eq("id", documentId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 });

  // Remove the stored file first (ignore failures) so no orphan remains.
  if (doc.storage_path) {
    await supabase.storage.from("case-files").remove([doc.storage_path]);
  }

  // Sections cascade from case_documents.document_id.
  const { error } = await supabase
    .from("case_documents")
    .delete()
    .eq("id", documentId)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
