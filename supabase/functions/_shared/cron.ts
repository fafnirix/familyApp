import { HttpError } from './http.ts';

/** Funkcie spúšťané plánovačom alebo webhookom posielajú hlavičku x-cron-secret. */
export function requireCronSecret(req: Request) {
  const expected = Deno.env.get('CRON_SECRET');
  if (!expected || req.headers.get('x-cron-secret') !== expected) throw new HttpError(401, 'Neoprávnené volanie');
}
