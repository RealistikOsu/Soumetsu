import { optionalCaller } from '$server/auth';
import { handle, ok } from '$server/respond';
import { paramsOf } from '$server/wrapped/params';
import { wrappedFor } from '$server/wrapped/summary';

export const GET = handle(async ({ request, params, url }) => {
  const { id, year } = paramsOf(params);
  const viewer = (await optionalCaller(request))?.id ?? null;
  return ok(await wrappedFor(id, year, viewer, url.searchParams.get('share')));
});
