import type { Plugin } from "unified";
import type { Parent, Root, Text, Link } from "mdast";
import { visit, SKIP } from "unist-util-visit";

/**
 * An X handle: 1-15 letters, digits or underscores after "@". Not part of an
 * email address, a URL path or a longer word.
 */
export const X_HANDLE_RE = /(?<![\w@/.])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/g;

const SKIP_PARENT_TYPES = new Set([
  "link",
  "linkReference",
  "inlineCode",
  "code",
]);

/** Links every @handle in prose to that account on X. */
export const remarkXHandles: Plugin<[], Root> = () => (tree) => {
  visit(
    tree,
    "text",
    (
      node: Text,
      index: number | undefined,
      parent: Parent | null | undefined,
    ) => {
      if (!parent || index === undefined) return;
      if (SKIP_PARENT_TYPES.has(parent.type)) return;

      const value = node.value;
      const re = new RegExp(X_HANDLE_RE.source, X_HANDLE_RE.flags);
      const children: Array<Text | Link> = [];
      let cursor = 0;
      let match: RegExpExecArray | null;

      while ((match = re.exec(value)) !== null) {
        if (match.index > cursor) {
          children.push({
            type: "text",
            value: value.slice(cursor, match.index),
          });
        }
        children.push({
          type: "link",
          url: `https://x.com/${match[1]}`,
          children: [{ type: "text", value: match[0] }],
          data: {
            hProperties: {
              className: ["x-handle-link"],
              target: "_blank",
              rel: "noopener noreferrer",
            },
          },
        });
        cursor = match.index + match[0].length;
      }

      if (children.length === 0) return;
      if (cursor < value.length) {
        children.push({ type: "text", value: value.slice(cursor) });
      }
      parent.children.splice(index, 1, ...children);
      return [SKIP, index + children.length];
    },
  );
};
