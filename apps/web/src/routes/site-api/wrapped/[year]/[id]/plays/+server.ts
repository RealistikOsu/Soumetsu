import { handle, ok } from '$server/respond';
import { ownerOf } from '$server/wrapped/params';
import { wrappedPlays } from '$server/wrapped/summary';

export const GET = handle(async ({ request, params, url }) => {
  const { id, year } = await ownerOf(request, params);
  return ok(await wrappedPlays(id, year, (url.searchParams.get('q') ?? '').slice(0, 100)));
});
