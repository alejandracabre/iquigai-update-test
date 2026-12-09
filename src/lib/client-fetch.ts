export async function postJson<T>(url: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Took too long, try again");
  }
  const text = await response.text();
  if (!text) throw new Error(response.status === 504 ? "Vercel timeout" : "Took too long, try again");
  let parsed: (T & { error?: string }) | null = null;
  try {
    parsed = JSON.parse(text) as T & { error?: string };
  } catch {
    throw new Error(response.status === 504 ? "Vercel timeout" : "Took too long, try again");
  }
  if (!response.ok) {
    throw new Error(parsed.error || (response.status === 504 ? "Vercel timeout" : "Took too long, try again"));
  }
  return parsed;
}
