import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractAboutHtml, parseLanguageTable, stripHtml, countImages, decodeEntities,
  extractInnerHtmlById, stripHtml as _strip, MANUAL_ROADMAP,
} from '../src/api.mjs';
import { ROOT } from './helpers.mjs';

const FIXTURE_HTML = path.join(ROOT, 'examples', 'fixtures', '4197610', '4197610.koreana.html');

test('storepage: extractInnerHtmlById handles nested divs', () => {
  const html = '<div id="x" class="a"><div><p>in</p></div><span>tail</span></div><p>after</p>';
  assert.equal(extractInnerHtmlById(html, 'x'), '<div><p>in</p></div><span>tail</span>');
  assert.equal(extractInnerHtmlById(html, 'missing'), null);
});

test('storepage: stripHtml decodes entities and drops scripts', () => {
  assert.equal(stripHtml('<p>A&nbsp;B &amp; C</p><script>alert(1)</script>'), 'A B & C');
  assert.equal(stripHtml('<p>line1</p><p>line2</p>'), 'line1 line2');
  assert.equal(stripHtml('&#54620;&#44544; &#x0041;'), '한글 A');
  assert.equal(decodeEntities('&lt;b&gt; &quot;q&quot; &#39;s&#39;'), '<b> "q" \'s\'');
});

test('storepage: countImages counts <img> tags', () => {
  assert.equal(countImages('<p><img src="a.jpg"></p><p><img alt="b"></p>'), 2);
  assert.equal(countImages('<p>no images</p>'), 0);
  assert.equal(countImages(''), 0);
});

test('storepage: real 4197610 korean store page fixture parses (About 4945 chars HTML, languageTable 5 rows)', () => {
  const html = fs.readFileSync(FIXTURE_HTML, 'utf8');
  const about = extractAboutHtml(html);
  assert.ok(about && about.length > 4000, 'about html extracted');
  assert.equal(about.length, 4945);
  assert.equal([...stripHtml(about)].length, 2108);
  assert.equal(countImages(about), 0);
  assert.deepEqual(parseLanguageTable(html), { found: true, rows: 5 });
});

test('storepage: parseLanguageTable reports missing table', () => {
  assert.deepEqual(parseLanguageTable('<html><body>nothing</body></html>'), { found: false, rows: 0 });
  assert.deepEqual(parseLanguageTable('<div id="languageTable"><table><tr><th>x</th></tr><tr><td>English</td></tr></table></div>'), { found: true, rows: 1 });
  assert.deepEqual(parseLanguageTable(''), { found: false, rows: 0 });
});

test('storepage: roadmap lists the 4 manual (non-automated) Steamworks checks', () => {
  assert.equal(MANUAL_ROADMAP.length, 4);
  assert.ok(MANUAL_ROADMAP.some((s) => s.includes('safe area')));
});
