import { requireCaller } from '$server/auth';
import { Failure } from '$server/respond';

const positive = (value: string | undefined) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new Failure(404, 'wrapped.not_found');
  return number;
};

export function paramsOf(params: { year?: string; id?: string }) {
  return { year: positive(params.year), id: positive(params.id) };
}

// Picking and listing plays are the owner's alone; anyone else sees the same 404 as a missing recap.
export async function ownerOf(request: Request, params: { year?: string; id?: string }) {
  const { year, id } = paramsOf(params);
  const caller = await requireCaller(request);
  if (caller.id !== id) throw new Failure(404, 'wrapped.not_found');
  return { year, id };
}
