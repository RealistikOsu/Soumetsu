import { requireCaller } from '$server/auth';
import { Failure } from '$server/respond';

// Anything past a signed INT can't exist, and would make the database throw instead of finding nothing.
const MAX_ID = 2_147_483_647;

const positive = (value: string | undefined) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > MAX_ID) {
    throw new Failure(404, 'wrapped.not_found');
  }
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
