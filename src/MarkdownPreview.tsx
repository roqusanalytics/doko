import { useEffect, useMemo, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import type { Element, Root } from "hast";
import { formatIpcError } from "./content-source";
import { normalizeMathDelimiters } from "./chatMath";
import { isRelativeImagePath, markdownRehypePlugins, markdownRemarkPlugins, MarkdownLink } from "./markdownRender";

const MAX_BYTES = 100 * 1024 * 1024;
const MAX_PIXELS = 80_000_000;
const PREVIEW_BLOCK = /^(?:h[1-6]|p|li|pre|hr|blockquote|ul|ol)$/;

function LocalImage({ id, src, alt }: { id?: string; src: string; alt: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stopped = false;
    let objectUrl = "";
    setUrl("");
    setError("");

    if (!isRelativeImagePath(src)) {
      setError("Remote and absolute image paths are blocked.");

      return;
    }

    if (!id || !window.folioDesktop) {
      setError("Local images are available in the desktop edition.");

      return;
    }

    void window.folioDesktop.content.asset(id, src).then(result => {
      if (stopped) return;

      if (result.data.byteLength > MAX_BYTES) throw new Error("Image is larger than 100 MiB.");
      objectUrl = URL.createObjectURL(new Blob([new Uint8Array(result.data)], { type: result.mime }));
      setUrl(objectUrl);
    }).catch(err => {
      if (!stopped) setError(formatIpcError(err, "Couldn't read this file. Try again."));
    });

    return () => {
      stopped = true;

      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, src, attempt]);

  return (
    <span className="markdown-image">
      {error ? (
        <span role="status">
          {alt || "Image"}: {error}{" "}
          {isRelativeImagePath(src) && id && (
            <button className="content-inline-button" onClick={() => setAttempt(attempt + 1)}>Retry</button>
          )}
        </span>
      ) : url ? (
        <img
          src={url}
          alt={alt}
          onError={() => setError("Couldn't decode this image.")}
          onLoad={event => {
            if (event.currentTarget.naturalWidth * event.currentTarget.naturalHeight > MAX_PIXELS) {
              setError("Image exceeds 80 million pixels.");
            }
          }}
        />
      ) : (
        <span role="status">Loading image…</span>
      )}
    </span>
  );
}

interface HeadingNode {
  type: string;
  children?: HeadingNode[];
  data?: { hProperties?: { id?: string } };
}

function headingAnchors(ids: readonly string[]) {
  return () => (tree: HeadingNode) => {
    let index = 0;

    const visit = (node: HeadingNode) => {
      if (node.type === "heading") {
        const id = ids[index++];

        if (id) node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id } };
      }

      node.children?.forEach(visit);
    };

    visit(tree);
  };
}

function highlightMarkdownBlock(offset: number | undefined) {
  return () => (tree: Root) => {
    if (offset === undefined) return;
    let target: Element | undefined;
    let previous: Element | undefined;

    const visit = (node: Root | Element) => {
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;

      if (node.type === "element" && PREVIEW_BLOCK.test(node.tagName) && start !== undefined) {
        if (start <= offset && end !== undefined && end > offset) target = node;

        if (!previous || start <= offset) previous = node;
      }

      node.children.forEach(child => { if (child.type === "element") visit(child); });
    };

    visit(tree);
    const block = target ?? previous;

    if (block) {
      block.properties.className = [...(Array.isArray(block.properties.className) ? block.properties.className : []), "markdown-edit-highlight"];
    }
  };
}

export function MarkdownPreview({ doc, text, headingIds, reveal }: {
  doc: MarkdownDocument;
  text: string;
  headingIds: readonly string[];
  reveal?: number;
}) {
  const anchors = useMemo(() => headingAnchors(headingIds), [headingIds]);

  const components = useMemo(() => ({
    a: ({ href, children }: { href?: string; children?: ReactNode }) => <MarkdownLink href={href} external>{children}</MarkdownLink>,
    img: ({ src, alt }: { src?: string | Blob; alt?: string }) => <LocalImage id={doc.id} src={typeof src === "string" ? src : ""} alt={alt ?? ""} />,
  }), [doc.id]);

  let offset: number | undefined;

  const normalized = normalizeMathDelimiters(text, reveal === undefined ? undefined : (source, rendered) => {
    if (source <= reveal) offset = rendered;
  });

  return (
    <section className="markdown-preview" aria-label="Markdown preview" tabIndex={0}>
      {!text ? (
        <p className={reveal === undefined ? "content-empty" : "content-empty markdown-edit-highlight"}>Your preview appears here.</p>
      ) : (
        <ReactMarkdown
          skipHtml
          remarkPlugins={markdownRemarkPlugins(anchors)}
          rehypePlugins={markdownRehypePlugins({}, highlightMarkdownBlock(offset))}
          urlTransform={url => url}
          components={components}
        >
          {normalized}
        </ReactMarkdown>
      )}
    </section>
  );
}
