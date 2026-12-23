// Browser regression fixture. Open mastodon-regular.html from a local static server.
import { loadRegularMastodonCard } from '../CoreJS/mastodon-regular.js?v=mastodon-tooltip-20261224';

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
    assert(!short.querySelector('.mastodon-alt-button'), 'Text-only post has ALT button');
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
    assert(body.querySelectorAll('.mastodon-alt-button').length === 1, 'Only the image should get ALT');
    assert(body.querySelector('.mastodon-alt-tooltip p').textContent === 'Photo', 'Incorrect single-image ALT');
    assert(body.querySelector('video')?.controls && body.querySelector('audio')?.controls, 'Media controls missing');
    assert(body.querySelector('.mastodon-link-preview')?.textContent.includes('Preview'), 'Link preview missing');
    assert(body.querySelector('.mastodon-poll')?.textContent.includes('Second'), 'Poll missing');
    assert(body.querySelector('.mastodon-quote')?.textContent.includes('Quoted text.'), 'Accepted quote missing');
    const nested = body.querySelector('.mastodon-quote .mastodon-regular-card');
    assert(nested.querySelector('footer a').href === 'https://example.invalid/@tester/42', 'Quote timestamp uses parent link');
    assert(nested.querySelector('.mastodon-counts').textContent.includes('7 quotes') && !nested.querySelector('.mastodon-counts').textContent.includes('4 quotes'), 'Quote count applied to the wrong card');
    assert(Array.from(mixed.children).find(el => el.classList.contains('mastodon-counts')).textContent.includes('4 quotes'), 'Parent quote count missing');

    // A single attachment remains full width. Four (including a missing-size
    // photo and an invalid source) share one strip and keep their order.
    assert(!body.querySelector('.mastodon-photo-gallery'), 'Single image must not use a strip');
    const files = Array.from({ length: 4 }, (_, i) => ({
      type: 'image', url: 'https://media.example.invalid/photo-' + i + '.jpg',
      description: i === 1 ? '  ' : i === 2 ? 'Line 1\n<script>not markup</script>' : 'Photo ' + (i + 1),
      meta: i === 2 ? {} : { original: { width: 800 + i * 200, height: 600 } },
    }));
    files[3].url = 'javascript:alert(1)';
    status = { ...base, media_attachments: files };
    const galleryCard = await load();
    const strip = galleryCard.querySelector('.mastodon-photo-gallery.x-photo-strip');
    assert(strip && strip.children.length === 4, 'Expected one four-photo strip');
    assert(strip.getAttribute('aria-label') === '4 photos', 'Missing gallery label');
    assert(strip.children[0].querySelector('img').alt === 'Photo 1', 'Photo order lost');
    assert(strip.children[1].querySelector('img').width === 1000, 'Natural dimensions lost');
    assert(strip.children[2].querySelector('img').referrerPolicy === 'no-referrer', 'Unsafe image policy');
    assert(strip.children[3].querySelector('a').href === post.url && !strip.children[3].querySelector('img'), 'Unsafe source did not fall back');
    assert(!strip.children[1].querySelector('.mastodon-alt-button'), 'Whitespace description has ALT');
    assert(strip.querySelectorAll('.mastodon-alt-button').length === 3, 'Per-image ALT count incorrect');
    const description = strip.children[2].querySelector('.mastodon-alt-tooltip p');
    assert(description.textContent === files[2].description && !description.children.length, 'ALT not preserved as plain text');
    assert(!galleryCard.querySelector('[src^="javascript:"]'), 'Unsafe image URL exposed');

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
    return { short, long, mixed, galleryCard };
  } finally { globalThis.fetch = savedFetch; }
}
