import type { ReactNode } from "react";
import type ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

type RemarkPlugins = NonNullable<Parameters<typeof ReactMarkdown>[0]["remarkPlugins"]>;

type RehypePlugins = NonNullable<Parameters<typeof ReactMarkdown>[0]["rehypePlugins"]>;

export function markdownRemarkPlugins(...extra: RemarkPlugins): RemarkPlugins {
  return [[remarkMath, { singleDollarTextMath: false }], ...extra];
}

export function markdownRehypePlugins(opts: { mathml?: boolean } = {}, ...extra: RehypePlugins): RehypePlugins {
  return [
    [
      rehypeKatex,
      opts.mathml
        ? { output: "mathml", trust: false, strict: "ignore", maxExpand: 1000, maxSize: 20 }
        : { trust: false, strict: "ignore", maxExpand: 1000, maxSize: 20 },
    ],
    ...extra,
  ];
}

export function isRelativeImagePath(src: string): boolean {
  return !!src && !/^[a-z][a-z\d+.-]*:|^[\\/#]/i.test(src);
}

export function isSafeMarkdownLink(href: string): boolean {
  return /^https?:\/\//i.test(href) || href.startsWith("#");
}

export function MarkdownLink({ href, children, external = false }: {
  href?: string;
  children?: ReactNode;
  external?: boolean;
}) {
  if (!href || !isSafeMarkdownLink(href)) return <span>{children}</span>;

  return external && !href.startsWith("#")
    ? <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>
    : <a href={href} rel="noreferrer">{children}</a>;
}
