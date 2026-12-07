import katex from 'katex';
import { useMemo } from 'react';

interface MathTextProps {
  text: string;
  className?: string;
}

type Segment =
  | { type: 'text'; value: string }
  | { type: 'inline-math'; value: string }
  | { type: 'block-math'; value: string };

/**
 * $$...$$ 블록 수식과 $...$ 인라인 수식을 분리하여 KaTeX로 안전하게 렌더링합니다.
 * HTML 주입을 막기 위해 일반 텍스트는 React 텍스트 노드로 렌더링하고,
 * 수식 토큰만 katex.renderToString(throwOnError: false)으로 처리합니다.
 */
function parseMathSegments(input: string): Segment[] {
  const segments: Segment[] = [];
  const regex = /(\$\$[\s\S]+?\$\$|\$(?:\\.|[^$\\])+\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ type: 'block-math', value: token.slice(2, -2).trim() });
    } else if (token.startsWith('$') && token.endsWith('$')) {
      segments.push({ type: 'inline-math', value: token.slice(1, -1).trim() });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ type: 'text', value: input.slice(lastIndex) });
  }
  return segments;
}

export function MathText({ text, className = '' }: MathTextProps) {
  const segments = useMemo(() => parseMathSegments(text || ''), [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          // 줄바꿈과 간단한 **굵게** 지원
          const lines = seg.value.split('\n');
          return (
            <span key={idx}>
              {lines.map((line, lIdx) => (
                <span key={lIdx}>
                  {renderBoldText(line)}
                  {lIdx < lines.length - 1 ? <br /> : null}
                </span>
              ))}
            </span>
          );
        }

        const html = katex.renderToString(seg.value, {
          displayMode: seg.type === 'block-math',
          throwOnError: false,
          strict: false,
        });

        if (seg.type === 'block-math') {
          return (
            <span
              key={idx}
              className="block my-1.5"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        return <span key={idx} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </span>
  );
}

function renderBoldText(line: string) {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}
