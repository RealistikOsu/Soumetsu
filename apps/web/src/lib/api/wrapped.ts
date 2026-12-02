import type { InterestingPlay, WrappedPlay, WrappedSummary } from '$lib/wrapped/types';
import { siteApi } from './client';

export interface WrappedResponse {
  summary: WrappedSummary;
  owner: boolean;
  user: { id: number; username: string };
}

export const wrapped = (year: number, id: number, signal?: AbortSignal) =>
  siteApi.get<WrappedResponse>(`/wrapped/${year}/${id}`, undefined, signal);

export const hasWrapped = (year: number, id: number, signal?: AbortSignal) =>
  siteApi.get<boolean>(`/wrapped/${year}/${id}/exists`, undefined, signal);

export const setWrappedPick = (year: number, id: number, ref: string | null) =>
  siteApi.put<InterestingPlay | null>(`/wrapped/${year}/${id}/pick`, { ref });

export const wrappedPlays = (year: number, id: number, term: string, signal?: AbortSignal) =>
  siteApi.get<WrappedPlay[]>(`/wrapped/${year}/${id}/plays`, { q: term || undefined }, signal);
