import { createMastodonCard } from './mastodon-card.js?v=mastodon-cards-20261220';

// Friend Camp supplies HTML. Rebuild just paragraphs, line breaks, and safe links.
function appendContent(target, source) {
  for (const node of source.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) target.append(node.data);
    else if (node.nodeName === 'BR') target.append(document.createElement('br'));
    else if (node.nodeName === 'P') {
      const p = document.createElement('p');
      appendContent(p, node);
      target.append(p);
    } else if (node.nodeName === 'A' && node.getAttribute('href')?.startsWith('https://')) {
      const link = document.createElement('a');
      link.href = node.getAttribute('href');
      link.target = '_blank';
      link.rel = 'noopener noreferrer nofollow';
      link.textContent = node.textContent;
      target.append(link);
    } else if (node.nodeName === 'SPAN' || node.nodeName === 'A') {
      target.append(node.textContent);
    }
  }
}

function appendMedia(body, file) {
  if (!file.url?.startsWith('https://friend.camp/')) return;
  if (file.type === 'image') {
    const image = document.createElement('img');
    image.alt = file.description || '';
    image.referrerPolicy = 'no-referrer';
    image.src = file.url;
    body.append(image);
  } else if (['video', 'gifv', 'audio'].includes(file.type)) {
    const media = document.createElement(file.type === 'audio' ? 'audio' : 'video');
    media.controls = true;
    media.preload = 'metadata';
    media.src = file.url;
    if (file.description) media.setAttribute('aria-label', file.description);
    body.append(media);
  }
}

export async function loadFriendCampCard(post, signal) {
  const response = await fetch(`https://friend.camp/api/v1/statuses/${post.id}`, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal,
  });
  if (!response.ok) throw new Error('Friend Camp post unavailable');
  const status = await response.json();
  const user = status?.account;
  if (status?.id !== post.id || status.visibility !== 'public' || status.local_only ||
      status.sensitive || status.spoiler_text || status.reblog || !user?.username ||
      !/^[a-z0-9_]+$/i.test(user.username) || user.acct !== user.username) {
    throw new Error('Cannot preview this Friend Camp post');
  }
  const { article, body } = createMastodonCard(post, {
    username: user.username, name: user.display_name, avatar: user.avatar_static || user.avatar,
    createdAt: status.created_at, replies: status.replies_count, boosts: status.reblogs_count,
    favourites: status.favourites_count,
  });
  if (status.language) body.lang = status.language;
  const template = document.createElement('template');
  template.innerHTML = status.content || '';
  appendContent(body, template.content);
  for (const file of status.media_attachments || []) appendMedia(body, file);
  if (!body.textContent.trim() && !body.querySelector('img, video, audio')) {
    throw new Error('Empty Friend Camp post');
  }
  return article;
}
