import { createClient } from "@/lib/supabase/server";
import GeneratorPage from "./generator-page";

export default async function Home() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  return <GeneratorPage user={user} />;
}
