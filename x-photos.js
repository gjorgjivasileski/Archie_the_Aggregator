// X's widget crops tall images. Use FxTwitter only to locate the public
// attachments, then load uncropped, feed-sized photos directly from X.
function photoSource(photo) {
  const match = /^https:\/\/pbs\.twimg\.com\/media\/([\w-]+)\.(jpg|png|webp)(?:\?.*)?$/.exec(photo.url);
  if (!match) throw new Error('Unsupported X photo URL');
  const [, key, format] = match;
  return `https://pbs.twimg.com/media/${key}?format=${format}&name=medium`;
}

async function photoLink(src, status, index, signal) {
  const number = index + 1;
  const image = new Image();
  image.alt = status.media.all[index].alt_text || `View photo ${number} on X`;
  image.referrerPolicy = 'no-referrer';
  image.crossOrigin = 'anonymous';
  image.src = src;
  const cancel = () => image.removeAttribute('src');
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await image.decode();
  } finally {
    signal.removeEventListener('abort', cancel);
  }

  const link = document.createElement('a');
  link.href = `https://x.com/${status.author.screen_name}/status/${status.id}/photo/${number}`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer nofollow';
  link.append(image);
  return link;
}

export async function loadPhotos(post, signal) {
  signal.throwIfAborted();
  const response = await fetch(`https://api.fxtwitter.com/2/status/${post.id}`, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal,
  });
  if (!response.ok) throw new Error('X photo lookup failed');
  const { code, status } = await response.json();
  const media = status?.media?.all;
  // Hiding the card would also remove videos and GIFs. Leave those and
  // any sensitive or unavailable media to the native widget.
  if (code !== 200 || status?.id !== post.id || status.possibly_sensitive !== false ||
      status.author?.protected !== false || !/^\w+$/.test(status.author.screen_name || '') ||
      !Array.isArray(media) || !media.length || media.length > 4 ||
      !media.every(item => item.type === 'photo')) return null;

  signal.throwIfAborted();
  const sources = media.map(photoSource);
  const links = await Promise.all(sources.map((src, index) => photoLink(src, status, index, signal)));
  const gallery = document.createElement('div');
  gallery.className = 'x-photos';
  gallery.append(...links);
  return gallery;
}
