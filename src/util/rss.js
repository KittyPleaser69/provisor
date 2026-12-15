// Společný parser RSS/Atom pro Yahoo i české noviny.

export function decodeEntities(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

export function stripTags(s) {
  return decodeEntities(s)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tagText(block, name) {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decodeEntities(m[1]).trim() : '';
}

function toIso(value) {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Vrátí [{ title, summary, link, publishedAt }] pro RSS <item> i Atom <entry>. */
export function parseFeed(xml) {
  const blocks = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]);
  return blocks
    .map((block) => {
      let link = tagText(block, 'link');
      if (!link) {
        const href = block.match(/<link[^>]*href="([^"]+)"/i);
        link = href ? decodeEntities(href[1]) : '';
      }
      const title = stripTags(tagText(block, 'title'));
      const summary = stripTags(tagText(block, 'description') || tagText(block, 'summary') || tagText(block, 'content')).slice(0, 600);
      const publishedAt = toIso(
        tagText(block, 'pubDate') || tagText(block, 'published') || tagText(block, 'updated') || tagText(block, 'dc:date'),
      );
      return { title, summary, link, publishedAt };
    })
    .filter((i) => i.title);
}
