import { getMe } from "@/lib/auth";
import { authConfig } from "@/lib/authConfig";
import { readDb } from "@/lib/store";

// Always returns the sign-in config, even if the database is down, so the sign-in page can still show Google.
export async function GET() {
  let me = null;
  let error: string | undefined;
  try {
    me = await getMe(await readDb());
  } catch (e) {
    error = e instanceof Error ? e.message : "Server error";
    console.error("[auth/me]", error);
  }
  return Response.json({ me, config: authConfig(), error }, { headers: { "cache-control": "no-store" } });
}
