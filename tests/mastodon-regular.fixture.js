// Browser regression fixture. Open mastodon-regular.html from a local static server.
import { loadRegularMastodonCard } from '../CoreJS/mastodon-regular.js?v=mastodon-timestamp-20261222';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const post = { id: '123456', url: 'https://example.invalid/@tester/123456' };
const base = {
  id: post.id, url: post.url, visibility: 'public', sensitive: false,
  spoiler_text: '', local_only: false, created_at: '2026-12-21T12:00:00Z',
  language: 'en', account: { username: 'tester', acct: 'tester', display_name: 'Tester',
    url: 'https://example.invalid/@tester' },
  content: '<p>Short text.</p>', media_attachments: [], replies_count: 1,
  reblogs_count: 2, favourites_count: 3, quotes_count: 4,
};

export async function testRegularCards() {
  const savedFetch = globalThis.fetch;
  let status = base;
  globalThis.fetch = async (url, options) => {
    assert(url === 'https://example.invalid/api/v1/statuses/123456', 'Wrong API route');
    assert(options.credentials === 'omit' && options.redirect === 'error', 'Unsafe API request');
    return { ok: true, json: async () => status };
  };
  const load = () => loadRegularMastodonCard(post, new AbortController().signal);
  try {
    const short = await load();
    assert(short.querySelector('.mastodon-content').textContent === 'Short text.', 'Short text lost');
    assert(short.querySelector('footer time'), 'Missing footer');
    const timestamp = short.querySelector('footer a');
    assert(timestamp?.querySelector('time')?.dateTime === new Date(base.created_at).toISOString(), 'Timestamp must be the link');
    assert(timestamp.href === post.url && timestamp.target === '_blank' && timestamp.rel.includes('noopener'), 'Incorrect original-post link');
    assert(short.querySelector('footer').children.length === 1, 'Separate original link still present');

    status = { ...base, content: '<p>First paragraph</p>' +
      '<p>' + 'A long sentence. '.repeat(90) + '</p><p>Last line.</p>' };
    const long = await load();
    assert(long.querySelectorAll('.mastodon-content p').length === 3, 'Paragraphs lost');
    assert(long.querySelector('.mastodon-content').textContent.endsWith('Last line.'), 'Long text clipped');

    status = { ...base, content: '<p>Hello <strong>world</strong><br>' +
      '<a href="https://example.invalid/link"><span>safe link</span></a>' +
      '<a href="javascript:alert(1)">unsafe link</a>' +
      '<img src="https://example.invalid/tracker" onerror="alert(1)" alt="alt only">' +
      '<script>alert(1)</script><iframe src="https://example.invalid"></iframe>' +
      '<svg onload="alert(1)"></svg></p>',
      media_attachments: [
        { type: 'image', url: 'https://media.example.invalid/image.jpg', description: 'Photo',
          meta: { original: { width: 720, height: 480 } } },
        { type: 'video', url: 'https://media.example.invalid/video.mp4', description: 'Clip' },
        { type: 'audio', url: 'https://media.example.invalid/audio.mp3' },
      ],
      card: { url: 'https://example.invalid/article', title: 'Article', description: 'Preview' },
      poll: { options: [{ title: 'First', votes_count: 2 }, { title: 'Second' }], expired: false },
      quote: { state: 'accepted', quoted_status: { ...base, id: '42', url: 'https://example.invalid/@tester/42', quotes_count: 7, content: '<p>Quoted text.</p>' } },
    };
    const mixed = await load();
    const body = mixed.querySelector('.mastodon-content');
    assert(body.querySelector('strong').textContent === 'world', 'Formatting lost');
    assert(body.querySelector('br'), 'Line break lost');
    assert(body.querySelector('a[href="https://example.invalid/link"]'), 'Safe link lost');
    assert(!body.querySelector('p').querySelector('[href^="javascript:"], [onerror], [onload], script, iframe, svg'), 'Remote markup escaped sanitizer');
    assert(!body.querySelector('[src*="tracker"]'), 'Untrusted HTML image loaded');
    assert(body.querySelector('img[alt="Photo"]'), 'Photo missing');
    assert(body.querySelector('video')?.controls && body.querySelector('audio')?.controls, 'Media controls missing');
    assert(body.querySelector('.mastodon-link-preview')?.textContent.includes('Preview'), 'Link preview missing');
    assert(body.querySelector('.mastodon-poll')?.textContent.includes('Second'), 'Poll missing');
    assert(body.querySelector('.mastodon-quote')?.textContent.includes('Quoted text.'), 'Accepted quote missing');
    const nested = body.querySelector('.mastodon-quote .mastodon-regular-card');
    assert(nested.querySelector('footer a').href === 'https://example.invalid/@tester/42', 'Quote timestamp uses parent link');
    assert(nested.querySelector('.mastodon-counts').textContent.includes('7 quotes') && !nested.querySelector('.mastodon-counts').textContent.includes('4 quotes'), 'Quote count applied to the wrong card');
    assert(Array.from(mixed.children).find(el => el.classList.contains('mastodon-counts')).textContent.includes('4 quotes'), 'Parent quote count missing');

    status = { ...base, quote: { state: 'revoked', quoted_status: { ...base, content: '<p>Revoked secret</p>' } } };
    assert(!(await load()).textContent.includes('Revoked secret'), 'Revoked quote leaked');
    for (const patch of [{ sensitive: true }, { visibility: 'private' }, { local_only: true },
      { spoiler_text: 'Warning' }]) {
      status = { ...base, ...patch };
      let refused = false;
      try { refused = !(await load()); } catch { refused = true; }
      assert(refused, 'Restricted status must use native fallback');
    }

    status = { ...base, id: '999999' };
    assert(await load() === null, 'Wrong status accepted');
    return { short, long, mixed };
  } finally { globalThis.fetch = savedFetch; }
}
