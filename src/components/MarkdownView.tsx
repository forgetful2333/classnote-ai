import { useMemo } from 'react';
import DOMPurify from 'dompurify';
import katex from 'katex';
import { marked } from 'marked';

marked.setOptions({
  breaks: true,
  gfm: true,
});

interface MathToken {
  placeholder: string;
  expr: string;
  display: boolean;
}

function renderMarkdownWithKatex(raw: string): string {
  if (!raw) return '';

  const mathTokens: MathToken[] = [];
  let idx = 0;

  // 先保护代码块，避免代码里的 $ 被误当成数学公式
  const codeBlocks: string[] = [];
  let protectedText = raw.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const token = `@@CODE_BLOCK_${codeBlocks.length}@@`;
    codeBlocks.push(match);
    return token;
  });

  const stashMath = (expr: string, display: boolean): string => {
    const placeholder = `@@MATH_TOKEN_${idx++}@@`;
    mathTokens.push({ placeholder, expr: expr.trim(), display });
    return placeholder;
  };

  // 块级公式 $$...$$ 与 \[...\]
  protectedText = protectedText.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) =>
    stashMath(expr, true)
  );
  protectedText = protectedText.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) =>
    stashMath(expr, true)
  );

  // 行内公式 $...$ 与 \(...\)
  protectedText = protectedText.replace(
    /(?<!\\)\$([^\n$]+?)(?<!\\)\$/g,
    (_, expr) => stashMath(expr, false)
  );
  protectedText = protectedText.replace(/\\\((.+?)\\\)/g, (_, expr) =>
    stashMath(expr, false)
  );

  // 恢复代码块后再交给 marked 解析
  protectedText = protectedText.replace(/@@CODE_BLOCK_(\d+)@@/g, (_, n) => {
    return codeBlocks[Number(n)] ?? '';
  });

  const parsedHtml = marked.parse(protectedText, { async: false }) as string;
  let safeHtml = DOMPurify.sanitize(parsedHtml);

  for (const item of mathTokens) {
    const rendered = katex.renderToString(item.expr, {
      displayMode: item.display,
      throwOnError: false,
    });
    safeHtml = safeHtml.replace(item.placeholder, rendered);
  }

  return safeHtml;
}

export function MarkdownView({
  content,
  className = '',
}: {
  content: string;
  className?: string;
}) {
  const html = useMemo(() => renderMarkdownWithKatex(content), [content]);

  return (
    <div
      className={`markdown-body ${className}`.trim()}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
