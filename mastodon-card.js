// Common presentation only. Each server has its own request and visibility checks.
function addCount(container, value, singular, plural, path) {
  if (!Number.isSafeInteger(value) || value < 0) return;
  const stat = document.createElement('span');
  // The icon paths below are local constants.
  stat.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  stat.append(`${value.toLocaleString()} ${value === 1 ? singular : plural}`);
  container.append(stat);
}

export function createMastodonCard(post, { username, name, avatar, createdAt, replies, boosts, favourites }) {
  const article = document.createElement('article');
  article.className = 'mastodon-card';
  article.innerHTML = `
    <header>
      <a class="mastodon-author" target="_blank" rel="noopener noreferrer nofollow">
        <span><strong dir="auto"></strong></span>
      </a>
      <a class="mastodon-mark" target="_blank" rel="noopener noreferrer nofollow" aria-label="Open original post">
        <svg viewBox="0 0 79 75" role="img" aria-label="Mastodon"><use href="Buttons/icons.svg?v=mastodon-cards-20261220#mastodon-mark"/></svg>
      </a>
    </header>
    <div class="mastodon-content" dir="auto"></div>
    <div class="mastodon-counts"></div>
    <footer>
      <time></time>
      <a target="_blank" rel="noopener noreferrer nofollow">View original ↗</a>
    </footer>`;

  const server = new URL(post.url);
  const author = article.querySelector('.mastodon-author');
  author.href = new URL('/@' + username, server);
  author.querySelector('strong').textContent = name || username;
  author.querySelector('span').append(`@${username}@${server.hostname}`);
  if (typeof avatar === 'string' && avatar.startsWith(server.origin + '/')) {
    const image = document.createElement('img');
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.onerror = () => image.remove();
    image.src = avatar;
    author.prepend(image);
  }
  const counts = article.querySelector('.mastodon-counts');
  addCount(counts, replies, 'reply', 'replies', 'M21 11.5a9 9 0 0 1-13 8L3 21l1.5-5A9 9 0 1 1 21 11.5Z');
  addCount(counts, boosts, 'boost', 'boosts', 'M3 10V8a3 3 0 0 1 3-3h14m-4-4 4 4-4 4M21 14v2a3 3 0 0 1-3 3H4m4 4-4-4 4-4');
  addCount(counts, favourites, 'favourite', 'favourites', 'M12 21 3.8 13C-2 7 6 .1 12 6.2 18 .1 26 7 20.2 13Z');
  if (!counts.childElementCount) counts.remove();

  const time = article.querySelector('time');
  const date = new Date(createdAt);
  time.dateTime = date.toISOString();
  time.textContent = date.toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });
  article.querySelector('.mastodon-mark').href = post.url;
  article.querySelector('footer a').href = post.url;
  return { article, body: article.querySelector('.mastodon-content') };
}
