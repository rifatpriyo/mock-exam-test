export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

export async function requestObject(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Expected a JSON object.');
  return body as Record<string, unknown>;
}

export async function api(handler: () => Promise<unknown>) {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    return Response.json(await handler(), { headers });
  } catch (error) {
    if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status, headers });
    console.error('Learner API request failed', error instanceof Error ? error.name : 'UnknownError');
    return Response.json({ error: 'Something went wrong. Try again.' }, { status: 500, headers });
  }
}
