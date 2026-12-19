// Reentry allows reading public status pages but doesn't offer an iframe embed.
// Read the requested status in an inert template. Never mount the site's markup.
function link(url, text) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer nofollow';
  anchor.textContent = text;
  return anchor;
}

function paragraph(source) {
  const p = document.createElement('p');
  for (const node of source.childNodes) {
    const href = node.nodeName === 'A' && node.getAttribute('href');
    if (node.nodeName === 'BR') p.append(document.createElement('br'));
    else if (href && href.startsWith('https://')) p.append(link(href, node.textContent));
    else p.append(node.textContent);
  }
  return p;
}

function image(source) {
  const src = source?.getAttribute('src');
  if (!src?.startsWith('https://reentry.codl.fr/fileserver/')) return null;
  const img = document.createElement('img');
  img.alt = source.getAttribute('alt') || '';
  img.referrerPolicy = 'no-referrer';
  img.crossOrigin = 'anonymous';
  img.src = src;
  return img;
}

export async function loadReentryCard(post, signal) {
  const response = await fetch(post.url, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal,
  });
  if (!response.ok) throw new Error('Reentry post unavailable');
  const template = document.createElement('template');
  template.innerHTML = await response.text();
  const status = template.content.getElementById(post.id);
  const body = status?.querySelector('.status-body');
  if (!status?.matches('article.status.expanded') || !body || body.querySelector('details:not([open])')) {
    // Leave collapsed content and sensitive media on the original site.
    throw new Error('Cannot preview this Reentry post');
  }

  const article = document.createElement('article');
  article.className = 'reentry-card';
  const author = link(new URL('/@' + post.handle, post.url), '');
  author.className = 'reentry-author';
  const avatar = image(status.querySelector('.p-author .u-photo'));
  if (avatar) {
    avatar.alt = '';
    avatar.onerror = () => avatar.remove();
    author.append(avatar);
  }
  const identity = document.createElement('span');
  const name = document.createElement('strong');
  name.textContent = status.querySelector('.p-author .p-name')?.textContent.trim() || post.handle;
  identity.append(name, `@${post.handle}@reentry.codl.fr`);
  author.append(identity);
  article.append(author);

  const content = body.querySelector('.e-content');
  const paragraphs = Array.from(content?.querySelectorAll('p') || [], paragraph);
  const photos = body.querySelectorAll('.media .image-spoiler[open] a.photoswipe-slide > img[data-sensitive="false"]');
  if (!paragraphs.length && !photos.length) throw new Error('Empty Reentry post');
  if (content?.lang) article.lang = content.lang;
  // Keep long descriptions available without pushing the photo below the fold.
  const collapse = paragraphs.length > 1 && content.textContent.length > 500;
  if (collapse) article.append(paragraphs.shift());
  else article.append(...paragraphs);
  for (const photo of photos) {
    const thumbnail = image(photo);
    if (!thumbnail) continue;
    const preview = link(post.url, '');
    preview.className = 'reentry-photo';
    preview.setAttribute('aria-label', thumbnail.alt || 'View image on Reentry');
    thumbnail.onerror = () => preview.remove();
    preview.append(thumbnail);
    article.append(preview);
  }
  if (collapse) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Full caption';
    details.append(summary, ...paragraphs);
    article.append(details);
  }

  const footer = document.createElement('footer');
  const date = new Date(status.querySelector('.dt-published')?.dateTime);
  if (Number.isFinite(date.getTime())) {
    const time = document.createElement('time');
    time.dateTime = date.toISOString();
    time.textContent = date.toLocaleDateString('en', { dateStyle: 'medium' });
    footer.append(time);
  }
  footer.append(link(post.url, 'View original ↗'));
  article.append(footer);
  return article;
}
