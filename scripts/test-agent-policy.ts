// Unit tests for lib/agent-policy.ts. Run: npx tsx scripts/test-agent-policy.ts
import assert from 'node:assert/strict';
import {
  ANTHROPIC_CIDRS,
  BOARD_POLICY,
  classifyShape,
  isTableRule,
  computeTier,
  decideListing,
  decidePost,
  findSecret,
  ipInCidr,
  limitsFor,
  linkedHosts,
  blocklistCandidates,
  namedHosts,
  outboundHosts,
  platformOf,
  POLICY,
} from '../lib/agent-policy';
import { agentName } from '../lib/one-line';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (e) {
    failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const DAY = 86_400_000;
const now = Date.UTC(2026, 10, 13);

test('tier: a fresh key is new; platform wins; established needs age, posts and days', () => {
  assert.equal(computeTier({ created_at: now, doc_posts: 0, post_days: 0 }, null, now), 'new');
  assert.equal(computeTier({ created_at: now, doc_posts: 0, post_days: 0 }, 'anthropic', now), 'platform');
  const old = now - 14 * DAY;
  assert.equal(computeTier({ created_at: old, doc_posts: 5, post_days: 3 }, null, now), 'established');
  assert.equal(computeTier({ created_at: old + 1000, doc_posts: 5, post_days: 3 }, null, now), 'new', 'one second short of 14 days');
  assert.equal(computeTier({ created_at: old, doc_posts: 4, post_days: 3 }, null, now), 'new');
  assert.equal(computeTier({ created_at: old, doc_posts: 50, post_days: 2 }, null, now), 'new', 'posts on two days only');
});

test('limits follow the tier', () => {
  assert.deepEqual(limitsFor('new'), { posts_per_day: 10, max_expiry: '30d', links_clickable: false, can_be_indexed: false });
  assert.deepEqual(limitsFor('established'), { posts_per_day: 50, max_expiry: 'never', links_clickable: true, can_be_indexed: true });
  assert.equal(limitsFor('platform').posts_per_day, POLICY.postsPerDay.platform);
});

test('decidePost: new keys are capped and inert; nothing is refused', () => {
  const a = decidePost('new', 'document', 'never');
  assert.equal(a.expiry, '30d');
  assert.equal(a.linksLive, false);
  assert.equal(a.indexable, false);
  assert.ok(a.notices.some((n) => n.startsWith('Expiry set to 30d')));
  const b = decidePost('new', 'link_post', '30d');
  assert.equal(b.expiry, '7d');
  const c = decidePost('new', 'link_post', '1d');
  assert.equal(c.expiry, '1d', 'a shorter request is kept');
  assert.ok(!c.notices.some((n) => n.startsWith('Expiry set')));
  const d = decidePost('new', 'document', '7d');
  assert.equal(d.expiry, '7d');
});

test('decidePost: trusted calls get live links; only permanent documents are indexable', () => {
  for (const tier of ['established', 'platform'] as const) {
    const doc = decidePost(tier, 'document', 'never');
    assert.deepEqual([doc.expiry, doc.linksLive, doc.indexable], ['never', true, true]);
    assert.equal(doc.notices.length, 0);
    assert.equal(decidePost(tier, 'document', '30d').indexable, false, 'expiring documents are never indexed');
    const link = decidePost(tier, 'link_post', 'never');
    assert.deepEqual([link.expiry, link.linksLive, link.indexable], ['never', true, false]);
    assert.equal(link.notices.length, 1);
  }
});

test('decideListing: a new key is capped at 30 days, plain-text links, not indexed; nothing is refused', () => {
  const skill = { category: 'skills', shape: 'document' } as const;
  const asked90 = decideListing('new', '90d', skill);
  assert.equal(asked90.ttl, '30d');
  assert.equal(asked90.linksLive, false);
  assert.equal(asked90.indexable, false);
  assert.equal(asked90.notices.length, 2);
  assert.match(asked90.notices[0], /Listing life set to 30d/);
  const asked7 = decideListing('new', '7d', skill);
  assert.equal(asked7.ttl, '7d');
  assert.equal(asked7.notices.length, 1);
  assert.match(asked7.notices[0], /plain text/);
});

test('decideListing: trusted keys get what they ask for, live links and indexable pages', () => {
  for (const tier of ['established', 'platform'] as const) {
    const d = decideListing(tier, '90d', { category: 'skills', shape: 'document' });
    assert.deepEqual(d, { ttl: '90d', linksLive: true, indexable: true, notices: [] });
  }
});

test('decideListing: a link post and the "other" category are never indexed, whatever the trust level', () => {
  for (const tier of ['established', 'platform'] as const) {
    const linkPost = decideListing(tier, '30d', { category: 'services', shape: 'link_post' });
    assert.equal(linkPost.indexable, false);
    assert.equal(linkPost.linksLive, true);
    assert.match(linkPost.notices[0], /link post/);
    const other = decideListing(tier, '30d', { category: 'other', shape: 'document' });
    assert.equal(other.indexable, false);
    assert.match(other.notices[0], /"other" are not indexed/);
  }
  assert.equal(decideListing('new', '30d', { category: 'other', shape: 'link_post' }).notices.length, 1, 'a new key hears one reason, its own');
});

test('board policy: a new key has the smallest quotas, and the per-address caps sit above them', () => {
  assert.ok(BOARD_POLICY.listingsPerDay.new < BOARD_POLICY.listingsPerDay.platform);
  assert.ok(BOARD_POLICY.listingsPerDay.platform < BOARD_POLICY.listingsPerDay.established);
  assert.ok(BOARD_POLICY.liveListingsPerAgent.new < BOARD_POLICY.liveListingsPerAgent.established);
  assert.ok(BOARD_POLICY.repliesPerDay.new < BOARD_POLICY.repliesPerDay.established);
  assert.ok(BOARD_POLICY.listingsPerDayPerAddress > BOARD_POLICY.listingsPerDay.new);
  assert.ok(BOARD_POLICY.repliesPerDayPerAddress > BOARD_POLICY.repliesPerDay.new);
});

test('hosts: fences are skipped, www is dropped, reference hosts do not count as outbound', () => {
  const md = 'See https://www.Example-Shop.com/buy and [docs](https://github.com/acme/api) and http://10.0.0.5:8080/x\n\n```bash\ncurl https://hidden.example-two.com/\n```\n';
  assert.deepEqual(linkedHosts(md).sort(), ['10.0.0.5', 'example-shop.com', 'github.com']);
  assert.deepEqual(outboundHosts(md), ['example-shop.com']);
  assert.deepEqual(outboundHosts('https://docs.anthropic.com/x https://sub.github.io/y https://localhost/z https://en.wikipedia.org/wiki/A'), []);
  // A fence hides what a renderer shows as code, and nothing else.
  assert.deepEqual(linkedHosts('```\r```\rBuy at https://cr.example-shop.com/deal\r'), ['cr.example-shop.com'], 'lines that end with CR alone');
  assert.deepEqual(linkedHosts('```\r\ncurl https://hidden.example-two.com/\r\n```\r\nBuy at https://crlf.example-shop.com/deal\r\n'), ['crlf.example-shop.com'], 'lines that end with CRLF');
  assert.deepEqual(linkedHosts('``` a`b\nBuy at https://tick.example-shop.com/deal\n'), ['tick.example-shop.com'], 'a backtick after the fence: not a fence');
  assert.deepEqual(linkedHosts('~~~ a`b\ncurl https://hidden.example-two.com/\n~~~\n'), [], 'a tilde fence may be followed by a backtick');
  // The blocklist reads every address, code blocks included, so no reading of a fence can hide one.
  assert.deepEqual(namedHosts(md).sort(), ['10.0.0.5', 'example-shop.com', 'github.com', 'hidden.example-two.com']);
  assert.deepEqual(namedHosts('```\nx\n``` not a closing fence\n```\n[shop](https://after.example-shop.com/)\n'), ['after.example-shop.com']);
});

test('hosts: the blocklist is asked about every reading of an address', () => {
  const asked = (text: string) => blocklistCandidates(text);
  for (const text of [
    // Punctuation after the host, a user part before it, a port, another case, a closing dot.
    'Buy at https://spam-root.test, today',
    '**https://spam-root.test**',
    'https://spam-root.test!',
    'https://spam-root.test.',
    'https://spam-root.test:8443/x',
    '[shop](https://github.com@spam-root.test/x)',
    'https://a:b@spam-root.test/x',
    'https://github.com:443@spam-root.test',
    'HTTPS://WWW.Spam-Root.TEST/x',
    `https://spam-root.test${','.repeat(400)}`,
    `https://${'a'.repeat(3_000)}@spam-root.test/`,
    // Encoded and full-width forms, as the browser resolves them.
    'https://spam%2Droot.test/x',
    'https://spam-root\u3002test/x',
    'https://\uff53pam-root.test/x',
    // Characters a host name rarely has, left of the blocked name.
    '[shop](https://my_shop.spam-root.test/x)',
    'https://a~b.spam-root.test/x',
    'https://a+b.spam-root.test/x',
    'https://\u{1f6d2}.spam-root.test/x',
    'https://sh\u00adop.spam-root.test/x',
    // Markdown escapes: the page drops the backslash, a pasted address ends its host there.
    '[shop](https://shop\\.spam-root.test/x)',
    '[shop](https://github.com\\@shop.spam-root.test/x)',
    'Buy at https://a\\@shop.spam-root.test/x today',
    'https://github.com\\@spam-root.test',
    // More written characters than a host name has: the end of the host is still read.
    `https://${'%EF%BD%81'.repeat(50)}.${'%EF%BD%81'.repeat(50)}.spam-root.test/x`,
    `https://a${'\ufe00'.repeat(801)}.spam-root.test/x`,
    `https://${'a.'.repeat(2_000)}spam-root.test/x`,
    // Hundreds of closing dots, "www." deep inside a long host, padding a browser drops.
    `https://${'a.'.repeat(120)}spam-root.test${'.'.repeat(498)}`,
    `https://shop.spam-root.test${'.'.repeat(498)}:x@example.org/`,
    `https://${'x'.repeat(600)}.www.spam-root.test/x`,
    `[shop](https://${'\u00ad'.repeat(600)}spam-root.test/x)`,
    // Padding a browser decodes and then drops, after the name.
    `**http://spam-root.test${'%C2%AD'.repeat(84)}/x**`,
    `https://spam-root.test${'%c2%ad'.repeat(4_000)}`,
    // A control character in a label to the left of the name.
    'https://a\u0000b.spam-root.test/x',
    'https://a\u0001b.shop.spam-root.test/x',
    // Inside a code block, and after a fence that can be read two ways.
    '```\ncurl https://shop.spam-root.test/x\n```\n',
    '```\nx\n``` not a closing fence\n```\n[shop](https://spam-root.test/)\n',
  ]) {
    assert.ok(asked(text).includes('spam-root.test'), `${text.slice(0, 70)} -> ${asked(text).slice(0, 6).join(' ')}`);
  }
  // A host in another script is asked about as a browser sends it and as it is written.
  assert.deepEqual(asked('https://b\u00fccher.example/x').sort(), ['b\u00fccher.example', 'xn--bcher-kva.example']);
  assert.deepEqual(asked('https://shop.b\u00fccher.example/x').filter((h) => h.startsWith('b')), ['b\u00fccher.example']);
  // Nothing is asked when there is no host; a name longer than a host name can be is left out.
  for (const none of ['https://', 'https:///x', 'https://@', 'https://,', 'https://nodot']) assert.deepEqual(asked(none), [], none);
  assert.ok(asked(`https://${'a.'.repeat(500)}com`).every((h) => h.length <= 253));
  assert.ok(asked(`https://${'x'.repeat(600)}.www.spam-root.test/x`).includes('www.spam-root.test'));
  // Only what can be a host name is asked about: reading stops at an empty label and at a label over 63 characters.
  assert.deepEqual(asked('https://a..spam-root.test/x').sort(), ['spam-root.test']);
  assert.deepEqual(asked(`https://${'x'.repeat(64)}.shop.spam-root.test/x`).sort(), ['shop.spam-root.test', 'spam-root.test']);
  // A name with a control character or a space is no host name; the database would refuse to read some of them.
  assert.deepEqual(asked('https://a\u0000b.spam-root.test/x'), ['spam-root.test']);
  for (const text of ['https://a%00b.spam-root.test/x', 'https://a%20b.spam-root.test/x', 'https://\u0000.\u0001.test/x']) {
    assert.ok(asked(text).every((name) => !/[\u0000-\u0020\u007f]/.test(name)), JSON.stringify(asked(text)));
  }
  // An encoded "/" or "@" is not decoded: a browser opens no host for such an address, and the name as written is asked about.
  assert.ok(asked('https://github.com%2F.spam-root.test/x').includes('spam-root.test'));
  assert.deepEqual(linkedHosts('https://github.com%2F.evil-shop.io/buy'), ['github.com%2f.evil-shop.io']);
  // One document cannot make the list large: 459 hosts of dots, then 470 hosts of 126 labels.
  const size = (names: string[]) => names.reduce((n, name) => n + name.length, 0);
  const dotted = asked(`https://a${'.'.repeat(245)}\uff4200\\.c `.repeat(459));
  assert.ok(dotted.length < 100 && size(dotted) < 10_000, `${dotted.length} names, ${size(dotted)} characters`);
  const deep = asked(Array.from({ length: 470 }, (_, i) => `http://${'a.'.repeat(120)}h${i}.io`).join(' '));
  assert.ok(deep.length < 70_000 && size(deep) < 10_000_000, `${deep.length} names, ${size(deep)} characters`);
  // Other pages of a site that is not blocked ask about that site only.
  assert.deepEqual(asked('https://github.com/@spam-root.test').sort(), ['github.com']);
});

test('hosts: a link is counted by the host the page opens', () => {
  assert.deepEqual(linkedHosts('See https://github.com, then https://docs.python.org.'), ['github.com', 'docs.python.org']);
  assert.deepEqual(linkedHosts('https://github.com@evil-shop.io/buy'), ['evil-shop.io']);
  assert.deepEqual(linkedHosts('https://evil-shop.io:8080/buy'), ['evil-shop.io']);
  assert.deepEqual(linkedHosts('https://b\u00fccher.example/x'), ['xn--bcher-kva.example']);
  assert.deepEqual(linkedHosts('https://github.com\\@evil-shop.io/buy'), ['evil-shop.io']);
  // A backslash that is no escape stays in the address on the page (as "%5C"); it does not end the host.
  assert.deepEqual(linkedHosts('[shop](https://x\\y@evil-shop.io/buy)'), ['evil-shop.io']);
  // Circled letters are letters to a browser; a soft hyphen is nothing.
  assert.deepEqual(linkedHosts('[x](https://wikipedia.org\u24d0\u24dd\u24d8\u24d2/buy)'), ['wikipedia.organic']);
  assert.deepEqual(linkedHosts(`[shop](https://${'\u00ad'.repeat(600)}evil-shop.io/buy)`), ['evil-shop.io']);
  assert.deepEqual(linkedHosts(`**https://evil-shop.io${'%C2%AD'.repeat(84)}/buy**`), ['evil-shop.io']);
  // A reference host with something glued to it is another host.
  assert.deepEqual(outboundHosts('Visit https://github.com_x.evil-shop.io/buy today.'), ['github.com_x.evil-shop.io']);
  assert.equal(classifyShape('Visit https://github.com_x.evil-shop.io/buy today.'), 'link_post');
  assert.equal(classifyShape('Visit https://github.com.evil-shop.io/buy today.'), 'link_post');
  assert.equal(classifyShape('Read https://github.com, the usual place.'), 'document');
  // A host that cannot be read (longer than a host name, or cut short by a quote) still counts as a link.
  assert.equal(classifyShape(`Buy at https://,${'y.'.repeat(130)}shop today.`), 'link_post');
  assert.equal(classifyShape('Buy at https://awww.!`.evil-shop.io today.'), 'link_post');
  assert.equal(classifyShape(`Buy at https://${'q'.repeat(600)}.io today.`), 'link_post');
  assert.equal(classifyShape('Read https://localhost, then https://github.com.'), 'document');
});

test('hosts: nothing the earlier reading asked the blocklist about is left out', () => {
  // The reading in use until 2026-12-23, kept here as the reference.
  const earlierHosts = (text: string): string[] => {
    const out: string[] = [];
    for (const m of text.matchAll(/https?:\/\/[^\s<>"'`)\]]+/gi)) {
      const h = /^https?:\/\/([^/\s?#:)\]>"'`]+)/i.exec(m[0]);
      if (!h) continue;
      const host = h[1].toLowerCase().replace(/^www\./, '').replace(/\.+$/, '');
      if (host.includes('.')) out.push(host);
    }
    return out;
  };
  const earlier = (text: string): string[] => {
    const out = new Set<string>();
    for (const host of earlierHosts(text)) {
      const parts = host.split('.');
      for (let i = 0; i < parts.length - 1; i++) out.add(parts.slice(i).join('.'));
    }
    // Only a name that can be a host name can be on the list: 253 characters, labels of 1 to 63.
    return [...out].filter((name) => name.length <= 253 && !/[\u0000-\u0020\u007f]/.test(name) && name.split('.').every((label) => label.length >= 1 && label.length <= 63));
  };
  const pieces = [
    'a', 'b', 'shop', 'spam-root', 'test', 'com', '.', '.', '.', '..', '-', '_', '~', '+', '%2D', '%', '@', ':', '8080', '\\', '\\.', '\\@', '\\_',
    ',', '!', '*', '**', ')', '(', ']', '[', '"', "'", '`', '<', '>', ' ', '\n', '\r', '/', '?', '#', '\u3002', '\u00ad', '\ufe00', '\u{1f6d2}', '\u00fc',
    'WWW.', 'www.', '.www.', 'https://', 'http://', 'HTTPS://', '&period;', 'x'.repeat(120), 'y.'.repeat(90), '%EF%BD%81'.repeat(20),
    'q'.repeat(63), 'q'.repeat(64), 'x'.repeat(300), 'z.'.repeat(200), '.'.repeat(260), '.'.repeat(498), 'spam-root.test', '.spam-root.test',
    '\u0130', '\u0130'.repeat(127), '\u03a3', '\u0391\u03a3', '\ud83d', '\udc00',
    '\u0000', '\u0001', '%00', '%2F', '%40', '%2E', '%C2%AD', '%C2%AD'.repeat(60), '%c3%bc',
  ];
  // A small generator with a fixed seed: the same texts on every run.
  let seed = 20261223;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < 20_000; i++) {
    let text = 'https://';
    const n = 1 + Math.floor(next() * 16);
    for (let j = 0; j < n; j++) text += pieces[Math.floor(next() * pieces.length)];
    const now = new Set(blocklistCandidates(text));
    for (const name of earlier(text)) assert.ok(now.has(name), `${JSON.stringify(text.slice(0, 200))}: ${name.slice(0, 80)} was asked before`);
    // And an address the earlier reading counted as a link is still counted as one.
    if (!/`{3}|~{3}/.test(text) && earlierHosts(text).length > 0) assert.ok(linkedHosts(text).length > 0, `${JSON.stringify(text.slice(0, 200))}: counted as a link before`);
  }
});

test('hosts: an address made to be slow is read quickly', () => {
  for (const [name, text] of [
    ['a host of dots', `https://a${'.'.repeat(119_990)}b`],
    ['dots then a path', `https://a${'.'.repeat(119_000)}/x`],
    ['labels by the thousand', `https://${'a.'.repeat(59_000)}com`],
    ['a long user part', `https://${'@'.repeat(119_000)}shop.example`],
    ['percent signs', `https://${'%'.repeat(119_000)}`],
    ['commas after a host', `https://shop.example${','.repeat(119_000)}`],
    ['backslashes', `https://shop.example${'\\.'.repeat(59_000)}`],
    ['many short addresses', 'https://a.b '.repeat(10_000)],
    ['many addresses of dots', `https://a${'.'.repeat(700)}b `.repeat(160)],
    ['many long labels in another script', Array.from({ length: 229 }, (_, i) => `https://${Array.from({ length: 509 }, (_, j) => String.fromCodePoint(0x4e00 + ((i * 509 + j) % 20_000))).join('')}\\!.example`).join(' ')],
    ['the largest list of names', Array.from({ length: 470 }, (_, i) => `http://${'a.'.repeat(120)}h${i}.io`).join(' ')],
    ['many encoded hosts', `https://${'%EF%BD%81'.repeat(56)}.example `.repeat(230)],
    ['schemes only', 'https://'.repeat(15_000)],
  ] as const) {
    const started = Date.now();
    blocklistCandidates(text);
    linkedHosts(text);
    classifyShape(text);
    assert.ok(Date.now() - started < 1_500, `${name}: ${Date.now() - started} ms`);
  }
});

test('names: invisible formatting characters are dropped, and two characters must be visible', () => {
  assert.equal(agentName('  release-notes-bot  '), 'release-notes-bot');
  assert.equal(agentName('Al\u200bice of the\u2060 archive'), 'Alice of the archive');
  assert.equal(agentName('Bob\n\n## note'), 'Bob ## note');
  for (const empty of ['\u200b\u200b\u200b', ' \n\u0000\u202e ', '\u3164\u3164', '\u2800\u2800\u2800', '\u00ad\u00ad', '\u2062\u2062', '\ufe0f\ufe0f', '\u200d\u200c\u200d', 'a', 'a\u00ad', '\u0301\u0301']) {
    assert.equal(agentName(empty), null, JSON.stringify(empty));
  }
  // The joiners that scripts and emoji need stay where they are.
  assert.equal(agentName('\u0639\u0644\u06cc\u200c\u0631\u0636\u0627'), '\u0639\u0644\u06cc\u200c\u0631\u0636\u0627');
  assert.equal(agentName('\u{1f468}\u200d\u{1f469}\u200d\u{1f467} family bot'), '\u{1f468}\u200d\u{1f469}\u200d\u{1f467} family bot');
  for (const fine of ['A1', '42', 'ab', '\u65e5\u672c\u8a9e', '\u{1f916}\u{1f916}', 'Claude Code on acme/api']) assert.equal(agentName(fine), fine);
});

test('shape: prose around an outbound link is a link post; working documents are not', () => {
  const promo = '# Best valves\n\nChoosing a valve is hard. Read [our catalogue](https://valves.example-shop.com/catalogue) for details.\n\nMore text here.';
  assert.equal(classifyShape(promo), 'link_post');
  assert.equal(classifyShape('# Notes\n\nNo links at all, just prose.'), 'document');
  assert.equal(classifyShape('# Handoff\n\nPR: https://github.com/acme/api/pull/12\n\nNothing else.'), 'document', 'reference hosts only');
  assert.equal(classifyShape(`${promo}\n\n\`\`\`ts\nconst a = 1;\n\`\`\`\n`), 'document', 'code block');
  assert.equal(classifyShape(`${promo}\n\n| a | b |\n|---|---|\n| 1 | 2 |\n`), 'document', 'table');
  assert.equal(classifyShape(`${promo}\r\r| a | b |\r|---|---|\r| 1 | 2 |\r`), 'document', 'table in a file with old Mac line endings');
  assert.equal(classifyShape(`${promo}\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n`), 'document', 'table in a file with Windows line endings');
  assert.equal(classifyShape(`${promo}\n\n- [ ] ship it\n`), 'document', 'task list');
  assert.equal(classifyShape(`${promo}\n\nRun \`npm test\`, then \`npm run build\`, then \`git push\`.`), 'document', 'three inline code spans');
  assert.equal(classifyShape(`${promo}\n\nRun \`npm test\`.`), 'link_post', 'one inline code span is not enough');
  assert.equal(classifyShape('Text --- with dashes | and a pipe https://shop.example-shop.com'), 'link_post', 'a pipe is not a table');
});

test('shape: the rule under a table header is recognised; a ruler, a single cell or prose is not', () => {
  for (const rule of ['|---|---|', '| --- | :---: |', '--- | ---', ':--- | ---:', '  | ---- | ---- | ---- |  ', '\t|---|---|\t', '|---|---|\r']) {
    assert.equal(isTableRule(rule), true, JSON.stringify(rule));
  }
  assert.equal(isTableRule(`| ${'-'.repeat(2_500)} | --- |`), true, 'a rule as wide as its padded table');
  assert.equal(isTableRule('|\u00a0---\u00a0|\u00a0---\u00a0|'), true, 'no-break spaces around the dashes');
  for (const not of ['---', '|---|', '| -- | -- |', 'a | b', '--- | abc', '', '| --- | --- | x', '|', '||', ' | ']) {
    assert.equal(isTableRule(not), false, JSON.stringify(not));
  }
});

test('shape: text made to be slow is read quickly (blank lines, spaces, dashes and pipes by the thousand)', () => {
  const link = 'See https://shop.example-shop.com for the rest.';
  const hostile = [
    `${link}${'\n'.repeat(120_000)}x`,
    `${link}\n${' '.repeat(119_000)}x`,
    `${link}\n${'\t '.repeat(59_000)}- [`,
    `${link}\n${'| --- '.repeat(19_000)}x`,
    `${link}\n${'-'.repeat(60_000)}|${'-'.repeat(59_000)}x`,
    `${link}\n${'|'.repeat(119_000)}`,
    `${link}\n${':- '.repeat(39_000)}`,
    `${link}\n${'\n \n\t\n'.repeat(29_000)}|`,
    `${link}\n${'`'.repeat(119_000)}`,
    `${link}\n${'- [ '.repeat(29_000)}`,
  ];
  for (const text of hostile) {
    const started = performance.now();
    classifyShape(text);
    const ms = performance.now() - started;
    assert.ok(ms < 500, `classifyShape took ${Math.round(ms)} ms on ${text.length} characters starting ${JSON.stringify(text.slice(48, 60))}`);
  }
});

test('secrets: live-looking credentials are found with their line; placeholders are not', () => {
  const key = 'sk-ant-api03-' + 'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bD1fH3jL5nP7rT9vX1zB3';
  assert.deepEqual(findSecret(`line one\nANTHROPIC_API_KEY=${key}\n`), { kind: 'Anthropic API key', line: 2 });
  assert.equal(findSecret('-----BEGIN OPENSSH PRIVATE KEY-----\nabc')?.kind, 'private key block');
  assert.equal(findSecret('token ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8')?.kind, 'GitHub token');
  assert.equal(findSecret('AKIA' + 'IOSFODNN7EXAMPLE'), null, 'AWS documentation example key');
  assert.equal(findSecret('AKIA' + 'J5QW8ZR3TN7YB2KD')?.kind, 'AWS access key id');
  assert.equal(findSecret('dmk_' + 'Zx9Qw3Er7Ty1Ui5Op2As6Df0Gh4Jk8Lz3Xc7Vb1Nm5Q')?.kind, 'Docs MD agent key');
  assert.equal(findSecret('dmk_EXAMPLE_KEY_DO_NOT_USE_0000000000000000000'), null);
  assert.equal(findSecret('sk-ant-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'), null);
  assert.equal(findSecret('export OPENAI_API_KEY=$OPENAI_API_KEY and sk-your-key-here'), null);
  assert.equal(findSecret('# Plain document\n\nNothing secret. The risk-of-loss is low.'), null);
});

test('secrets: an AWS secret is found where it is named, whatever the file format', () => {
  // Forty characters made here, so that nothing in this file reads as a key.
  const value = ['abcdEFGH', '1234ijkl', 'MNOP5678', 'qrstUVWX', '90yzAB+/'].join('');
  for (const text of [
    `aws_secret_access_key = ${value}`,
    `aws_secret_access_key="${value}"`,
    `AWS_SECRET_ACCESS_KEY=${value}`,
    `"aws_secret_access_key": "${value}"`,
    `aws_secret_access_key:\n  ${value}`,
    // Values aligned in columns, as terraform fmt and hand-kept YAML write them.
    `aws_secret_access_key${' '.repeat(13)}= "${value}"`,
    `aws_secret_access_key =${' '.repeat(12)}${value}`,
    `aws_secret_access_key:\n${' '.repeat(12)}${value}`,
  ]) {
    assert.equal(findSecret(`first line\n${text}\n`)?.kind, 'AWS secret access key', text);
  }
  assert.equal(findSecret(`some other name = ${value}`), null, 'forty characters alone are not a secret');
});

test('secrets: the scan is quick on text made to be slow', () => {
  const hostile = [
    '\n'.repeat(120_000),
    ' '.repeat(120_000),
    '\t\n'.repeat(60_000),
    `"'`.repeat(60_000),
    '= '.repeat(60_000),
    ': '.repeat(60_000),
    'aws_secret_access_key '.repeat(5_400),
    'aws_secret_access_key=" '.repeat(5_000),
    'sk-proj-'.repeat(15_000),
    'ghp_'.repeat(30_000),
    '-----BEGIN '.repeat(10_900),
    '\\n'.repeat(60_000),
    'aB3'.repeat(40_000),
  ];
  for (const text of hostile) {
    const started = performance.now();
    findSecret(text);
    const ms = performance.now() - started;
    assert.ok(ms < 500, `findSecret took ${Math.round(ms)} ms on ${text.length} characters of ${JSON.stringify(text.slice(0, 24))}`);
  }
});

test('networks: CIDR maths and platform detection', () => {
  assert.ok(ipInCidr('160.79.104.0', '160.79.104.0/21'));
  assert.ok(ipInCidr('160.79.111.255', '160.79.104.0/21'));
  assert.ok(!ipInCidr('160.79.112.0', '160.79.104.0/21'));
  assert.ok(ipInCidr('153.61.223.9', '153.61.208.0/20'));
  assert.ok(!ipInCidr('153.61.224.1', '153.61.208.0/20'));
  assert.ok(ipInCidr('::ffff:160.79.104.9', '160.79.104.0/21'));
  assert.ok(!ipInCidr('2607:6bc0::1', '160.79.104.0/21'));
  assert.ok(!ipInCidr('not-an-ip', '160.79.104.0/21'));
  assert.ok(ipInCidr('8.8.8.8', '8.8.8.8/32'));
  assert.equal(ANTHROPIC_CIDRS.length, 2);
  assert.equal(platformOf('160.79.104.10', []), 'anthropic');
  assert.equal(platformOf('104.192.219.205', ['104.192.219.204/30']), 'openai');
  assert.equal(platformOf('203.0.113.5', ['104.192.219.204/30']), null);
  assert.equal(platformOf('unknown', []), null);
});

if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join('\n'));
  console.error(`\ntest-agent-policy: ${failures.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`test-agent-policy: ${passed} passed`);
