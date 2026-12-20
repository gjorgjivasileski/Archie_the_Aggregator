// Render local public text notes using the same card layout as Reentry.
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

  // Only static markup goes here. Treat the note and display name as plain text.
  const article = document.createElement('article');
  article.className = 'reentry-card';
  article.innerHTML = `
    <a class="reentry-author" target="_blank" rel="noopener noreferrer nofollow">
      <span><strong></strong></span>
    </a>
    <p dir="auto"></p>
    <footer>
      <time></time>
      <a target="_blank" rel="noopener noreferrer nofollow">View original ↗</a>
    </footer>`;
  const author = article.querySelector('.reentry-author');
  author.href = new URL('/@' + user.username, post.url).href;
  author.querySelector('strong').textContent = user.name || user.username;
  author.querySelector('span').append(`@${user.username}@${new URL(post.url).hostname}`);
  const body = article.querySelector('p');
  body.style.whiteSpace = 'pre-wrap';
  body.textContent = note.text;
  const time = article.querySelector('time');
  const date = new Date(note.createdAt);
  time.dateTime = date.toISOString();
  time.textContent = date.toLocaleDateString('en', { dateStyle: 'medium' });
  article.querySelector('footer a').href = post.url;
  return article;
}
