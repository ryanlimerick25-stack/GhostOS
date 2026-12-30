import { createHash } from "node:crypto";
import { projectKey } from "../../../providers/project";

export async function trackSignup(id: string) {
  if (!id) return;
  const env = process.env.VERCEL_ENV ?? "development";
  const key = env === "production" ? projectKey : (process.env.POSTHOG_TEST_PROJECT_KEY || process.env.NEXT_PUBLIC_POSTHOG_TEST_PROJECT_KEY);
  if (!key || (env !== "production" && key === projectKey)) return;
  try {
    const response = await fetch("https://us.i.posthog.com/capture/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(2000),
      body: JSON.stringify({
        api_key: key,
        event: "signup_completed",
        properties: {
          distinct_id: id,
          $insert_id: createHash("sha256").update(env + ":signup:" + id).digest("hex"),
          environment: env,
        },
      }),
    });
    if (!response.ok) console.warn("Signup analytics rejected", response.status);
  } catch {
    console.warn("Signup analytics unavailable");
  }
}
