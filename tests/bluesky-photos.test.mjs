import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBlueskyPhotoCard } from '../CoreJS/bluesky-photos.js';

// Emulate the DOM operations the card uses. A display-only CDN response
// does not require Access-Control-Allow-Origin; a CORS-enabled image does.
class Element {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.queries = new Map();
    this.classList = { add() {}, toggle() {} };
    this.style = { setProperty() {} };
    this.textContent = '';
  }
  append(...items) { this.children.push(...items); }
  prepend(item) { this.children.unshift(item); }
  querySelector(selector) {
    if (!this.queries.has(selector)) this.queries.set(selector, new Element(selector));
    return this.queries.get(selector);
  }
  querySelectorAll(selector) {
    if (selector === '.x-mark, .x-date, .x-discussion') {
      return selector.split(', ').map(value => this.querySelector(value));
    }
    return [...this.queries.values()].filter(item => item.href);
  }
  addEventListener() {}
  setAttribute() {}
  remove() {}
}

class CdnImage extends Element {
  constructor() { super('img'); this.crossOrigin = null; }
  set src(url) { this._src = url; }
  get src() { return this._src; }
  async decode() {
    if (this.crossOrigin !== null) throw new Error('No Access-Control-Allow-Origin');
    this.naturalWidth = 720;
    this.naturalHeight = 720;
  }
}

test('Bluesky display-only photo gallery works on a CDN without CORS headers', async () => {
  const did = 'did:plc:nhq4o4gjskhj5tjdklu3';
  const id = '3n577xzq6wc2l';
  const uri = `at://${did}/app.bsky.feed.post/${id}`;
  const media = Array.from({ length: 4 }, (_, index) => ({
    fullsize: `https://cdn.bsky.app/img/feed_fullsize/plain/${did}/photo${index}@jpeg`,
    alt: 'Photo ' + (index + 1),
  }));
  const previous = { document: globalThis.document, Image: globalThis.Image, fetch: globalThis.fetch };
  globalThis.document = { createElement: tag => new Element(tag) };
  globalThis.Image = CdnImage;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ posts: [{
    uri, author: { did, handle: 'example.bsky.social' },
    record: { $type: 'app.bsky.feed.post', text: '', createdAt: '2026-12-21T19:01:27Z',
      embed: { $type: 'app.bsky.embed.images' } },
    embed: { $type: 'app.bsky.embed.images#view', images: media },
  }] }) });
  try {
    const card = await loadBlueskyPhotoCard({ id, url: 'https://bsky.app/profile/example.bsky.social/post/' + id },
      did, new AbortController().signal);
    assert.ok(card);
    const gallery = card.querySelector('.x-photos');
    assert.equal(gallery.children.length, 4);
    for (const link of gallery.children) {
      const [img] = link.children;
      assert.equal(img.crossOrigin, null, 'must not opt into CORS');
      assert.equal(img.referrerPolicy, 'no-referrer');
      assert.equal(img.naturalWidth, 720);
    }
  } finally {
    Object.assign(globalThis, previous);
  }
});
