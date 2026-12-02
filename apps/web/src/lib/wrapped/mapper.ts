import { avatarUrl, coverUrl, osuAvatarUrl } from '$lib/assets';
import type { WrappedBoard } from './types';

// Without an avatar (the mirror didn't answer) the mapper's most played set stands in.
export function mapperImage({ avatar, cover }: WrappedBoard['mappers'][number]) {
  if (!avatar) return coverUrl(cover, 'card');
  return avatar.osu ? osuAvatarUrl(avatar.id) : avatarUrl(avatar.id);
}
