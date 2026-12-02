import { bodyOf } from '$server/admin/common';
import { Failure, handle, ok } from '$server/respond';
import { ownerOf } from '$server/wrapped/params';
import { setPick } from '$server/wrapped/summary';

export const PUT = handle(async ({ request, params }) => {
  const { id, year } = await ownerOf(request, params);
  const { ref = null } = await bodyOf<{ ref: string | null }>(request);
  if (ref !== null && typeof ref !== 'string') throw new Failure(400, 'wrapped.invalid_pick');
  return ok(await setPick(id, year, ref));
});
