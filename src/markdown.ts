import { fromMarkdown } from 'mdast-util-from-markdown';
import { toMarkdown } from 'mdast-util-to-markdown';
import { mdxToMarkdown } from 'mdast-util-mdx';

/** Comments are Markdown input, never MDX programs. Preserve code and links. */
export function markdown(input: string): string {
  return safeMarkdown(fromMarkdown(input.trim()));
}

function safeMarkdown(tree: ReturnType<typeof fromMarkdown>): string {
  function escapeHtml(node: { type: string; children?: unknown[]; value?: string }) {
    if (node.type === 'html') node.type = 'text';
    for (const child of node.children ?? []) escapeHtml(child as Parameters<typeof escapeHtml>[0]);
  }
  escapeHtml(tree);
  return toMarkdown(tree, {
    extensions: [mdxToMarkdown()],
    unsafe: [
      { character: '<' },
      { atBreak: true, character: 'i', after: 'mport(?:[\\t ]|$)' },
      { atBreak: true, character: 'e', after: 'xport(?:[\\t ]|$)' },
    ],
  }).trim();
}

/** Use the first prose paragraph for overview entries and page metadata. */
export function summary(input: string): string {
  const paragraph = fromMarkdown(input.trim()).children.find(node => node.type === 'paragraph');
  if (!paragraph) return '';
  function text(node: { type: string; value?: string; children?: unknown[] }): string {
    if (node.type === 'html' || node.type === 'image' || node.type === 'imageReference') return '';
    if (node.type === 'break') return ' ';
    return node.value ?? node.children?.map(child => text(child as Parameters<typeof text>[0])).join('') ?? '';
  }
  const first = text(paragraph).replace(/\s+/g, ' ').trim();
  if (first.length <= 180) return first;
  const boundary = first.lastIndexOf(' ', 179);
  return first.slice(0, boundary > 90 ? boundary : 179) + '…';
}

export const prose = (value: string) => safeMarkdown({ type: 'root', children: [
  { type: 'paragraph', children: [{ type: 'text', value }] },
] });

export const literal = (value: string) => '`' + value.replace(/`/g, '&#96;') + '`';
/** Quoted JSX attributes use HTML entities, not JavaScript string escapes. */
export const attribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const fence = (value: string, language: string) => {
  const ticks = Math.max(3, ...Array.from(value.matchAll(/`+/g), m => m[0].length + 1));
  const delimiter = '`'.repeat(ticks);
  return `${delimiter}${language}\n${value}\n${delimiter}`;
};
