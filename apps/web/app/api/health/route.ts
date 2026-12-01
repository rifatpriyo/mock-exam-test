import { topics } from '@bangla-mock-prep/domain';

export function GET() {
  return Response.json(
    { status: 'ok', service: 'bangla-mock-prep', topics: topics.map(({ id }) => id) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
