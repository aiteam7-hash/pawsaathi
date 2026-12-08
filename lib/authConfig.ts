/** Which sign-in methods are available. Google needs Supabase's public URL + anon key; dev login is a local fallback. */
export function authConfig() {
  const google = !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const devLogin = !google && (process.env.NODE_ENV !== "production" || process.env.ALLOW_DEV_LOGIN === "true");
  return { google, devLogin };
}
