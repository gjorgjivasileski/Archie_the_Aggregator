import { createMastodonCard } from './mastodon-card.js?v=mastodon-cards-20261220';

// snug.moe exposes boosts as renotes in its Iceshrimp API.
// Fetch on demand so edits, removals and visibility changes are respected.
export async function loadIceshrimpCard(post, signal) {
  const response = await fetch(new URL('/api/notes/show', post.url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ noteId: post.id }),
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal,
  });
  if (!response.ok) throw new Error('Iceshrimp note unavailable');
  const note = await response.json();
  const user = note?.user;
  if (note?.id !== post.id || note.visibility !== 'public' || note.cw || note.isHidden ||
      typeof note.text !== 'string' || !note.text.trim() || user?.host ||
      typeof user?.username !== 'string' || !/^[a-z0-9_-]+$/i.test(user.username)) {
    throw new Error('Cannot preview this Iceshrimp note');
  }

  const { article, body } = createMastodonCard(post, {
    username: user.username, name: user.name, avatar: user.avatarUrl,
    createdAt: note.createdAt, replies: note.repliesCount, boosts: note.renoteCount,
  });
  const text = document.createElement('p');
  text.textContent = note.text;
  body.append(text);
  return article;
}
