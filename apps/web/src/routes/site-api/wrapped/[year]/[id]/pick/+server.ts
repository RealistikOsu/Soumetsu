import { Failure, handle, ok } from '$server/respond';
import { ownerOf } from '$server/wrapped/params';
import { setPick } from '$server/wrapped/summary';

export const PUT = handle(async ({ request, params }) => {
  const { id, year } = await ownerOf(request, params);
  const body: unknown = await request.json().catch(() => undefined);
  if (typeof body !== 'object' || body === null || !('ref' in body)) {
    throw new Failure(400, 'wrapped.invalid_pick');
  }
  const { ref } = body;
  if (ref !== null && typeof ref !== 'string') throw new Failure(400, 'wrapped.invalid_pick');
  return ok(await setPick(id, year, ref));
});
