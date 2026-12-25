const GENKIT_SERVER_URL = (process.env.GENKIT_SERVER_URL || "http://localhost:3101").replace(/\/+$/, "");

/**
 * Calls a Genkit flow on the genkit-server.
 * The server exposes the Genkit Reflection API:
 *   POST /api/runAction  { key: "/flow/<flowName>", input: data }  ->  { result }
 */
export async function runFlow<TInput, TOutput>(flowName: string, data: TInput): Promise<TOutput> {
  const key = `/flow/${flowName}`;
  try {
    const response = await fetch(`${GENKIT_SERVER_URL}/api/runAction`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ key, input: data }),
    });

    const raw = await response.text();
    let body: any = null;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      // Keep body as null and report the raw text below.
    }

    if (!response.ok) {
      const message = body?.error?.message || body?.message || raw || response.statusText;
      throw new Error(`Genkit Flow Error (${response.status}): ${message}`);
    }

    // The Reflection API can return HTTP 200 with an { error } body when a flow fails.
    if (body?.error) {
      throw new Error(`Genkit Flow Error: ${body.error.message || JSON.stringify(body.error)}`);
    }

    if (!body || !("result" in body)) {
      throw new Error(`Genkit Flow Error: invalid response: ${raw.slice(0, 300)}`);
    }

    return body.result as TOutput;
  } catch (error) {
    console.error(`Failed to run flow '${flowName}':`, error);
    throw error;
  }
}
