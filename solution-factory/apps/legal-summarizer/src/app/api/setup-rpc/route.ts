import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Retired endpoint. The RPC functions are managed by the SQL migrations in the
// repository root (MASTER_DATABASE_FIX.sql / MASTER_VECTOR_REBUILD.sql).
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  return NextResponse.json(
    { error: "Use the SQL migrations in the repository root (MASTER_DATABASE_FIX.sql) to update database functions." },
    { status: 410 }
  );
}
