import React from 'react';
import {
  cleanStreamText,
  stripRawMarkdownAsterisks,
  splitBilingualSegments,
  tokenizeInline,
} from '@shared/answerParser';

// Technical terms highlighted inside the live dialogue feed
const TECH_TERMS_REGEX =
  /\b(PostgreSQL|MySQL|Redis|Kafka|RabbitMQ|Docker|Kubernetes|K8s|FastAPI|Django|React|Next\.js|Node\.js|TypeScript|Python|Golang|Rust|GraphQL|gRPC|REST|WebSockets?|SSE|Microservices|Prisma|CI\/CD|AWS|GCP|Azure|Nginx|Linux|ACID|CAP|OAuth|JWT|Tailwind)\b/gi;
const TECH_TERMS_TEST =
  /\b(PostgreSQL|MySQL|Redis|Kafka|RabbitMQ|Docker|Kubernetes|K8s|FastAPI|Django|React|Next\.js|Node\.js|TypeScript|Python|Golang|Rust|GraphQL|gRPC|REST|WebSockets?|SSE|Microservices|Prisma|CI\/CD|AWS|GCP|Azure|Nginx|Linux|ACID|CAP|OAuth|JWT|Tailwind)\b/i;

const BOLD_PILLAR_RE = /^\s*(?:[•\-\*]\s*)?\*\*([^*]+)\*\*:?\s*(.*)$/;
const DASH_PILLAR_RE = /^([^-—]{3,35})\s*[-—]\s*(.*)$/;
const COLON_ANCHOR_PREFIX_RE = /^[•\-\*]\s*/;
const BOLD_OPEN_RE = /^\*\*/;
const BOLD_CLOSE_RE = /\*\*$/;

export function highlightTech(text: string): React.ReactNode[] {
  const cleaned = stripRawMarkdownAsterisks(cleanStreamText(text));
  if (!cleaned) return [];
  if (!TECH_TERMS_TEST.test(cleaned)) {
    return [cleaned];
  }
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  TECH_TERMS_REGEX.lastIndex = 0;
  while ((m = TECH_TERMS_REGEX.exec(cleaned))) {
    if (m.index > last) parts.push(cleaned.slice(last, m.index));
    parts.push(
      <span key={m.index} className="text-white font-semibold underline decoration-white/25 underline-offset-4">
        {m[0]}
      </span>
    );
    last = m.index + m[0].length;
  }
  if (last < cleaned.length) parts.push(cleaned.slice(last));
  return parts;
}

export function renderBilingualPhrase(text: string, isBilingualMode = false): React.ReactNode {
  const cleaned = cleanStreamText(text);
  if (!cleaned) return null;
  const segments = splitBilingualSegments(cleaned, isBilingualMode);
  return segments.map((seg, idx) => {
    if (seg.isHint) {
      return (
        <span
          key={idx}
          className="text-zinc-400 text-xs italic mx-1 inline-block select-all font-normal"
          title="Підказка рідною мовою (не читати вголос)"
        >
          {stripRawMarkdownAsterisks(seg.text)}
        </span>
      );
    }
    const tokens = tokenizeInline(seg.text);
    return (
      <span key={idx}>
        {tokens.map((tok, tIdx) => {
          if (tok.type === 'code') {
            return (
              <code
                key={tIdx}
                className="rounded border border-white/10 bg-[#09090b] px-1.5 py-0.5 font-mono text-[0.9em] text-zinc-100"
              >
                {tok.value}
              </code>
            );
          }
          if (tok.type === 'strong') {
            return (
              <strong key={tIdx} className="font-semibold text-white">
                {tok.value}
              </strong>
            );
          }
          if (tok.type === 'em') {
            return (
              <em key={tIdx} className="italic text-zinc-300">
                {tok.value}
              </em>
            );
          }
          return <React.Fragment key={tIdx}>{highlightTech(tok.value)}</React.Fragment>;
        })}
      </span>
    );
  });
}

export function formatPillarAnchor(text: string, isBilingualMode = false): React.ReactNode {
  const buffered = cleanStreamText(text);
  // Check for bold anchor pattern: **Anchor**: rest
  const boldMatch = buffered.match(BOLD_PILLAR_RE);
  if (boldMatch) {
    const [, anchor, rest] = boldMatch;
    return (
      <>
        <span className="text-white font-semibold bg-white/10 px-1.5 py-0.5 rounded mr-1.5">
          {highlightTech(anchor)}
        </span>
        <span className="text-zinc-200">{renderBilingualPhrase(rest, isBilingualMode)}</span>
      </>
    );
  }
  const colonIdx = buffered.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 45) {
    const anchor = buffered
      .slice(0, colonIdx)
      .replace(COLON_ANCHOR_PREFIX_RE, '')
      .replace(BOLD_OPEN_RE, '')
      .replace(BOLD_CLOSE_RE, '');
    const rest = buffered.slice(colonIdx + 1);
    return (
      <>
        <span className="text-white font-semibold bg-white/10 px-1.5 py-0.5 rounded mr-1.5">
          {highlightTech(anchor)}
        </span>
        <span className="text-zinc-200">{renderBilingualPhrase(rest, isBilingualMode)}</span>
      </>
    );
  }
  const dashMatch = buffered.match(DASH_PILLAR_RE);
  if (dashMatch) {
    return (
      <>
        <span className="text-white font-semibold bg-white/10 px-1.5 py-0.5 rounded mr-1.5">
          {highlightTech(dashMatch[1])}
        </span>
        <span className="text-zinc-400 mx-1">—</span>
        <span className="text-zinc-200">{renderBilingualPhrase(dashMatch[2], isBilingualMode)}</span>
      </>
    );
  }
  const words = buffered.split(' ');
  if (words.length > 3) {
    const anchor = words.slice(0, 3).join(' ');
    const rest = ' ' + words.slice(3).join(' ');
    return (
      <>
        <span className="text-white font-semibold bg-white/10 px-1.5 py-0.5 rounded mr-1.5">
          {highlightTech(anchor)}
        </span>
        <span className="text-zinc-200">{renderBilingualPhrase(rest, isBilingualMode)}</span>
      </>
    );
  }
  return <span className="text-zinc-200">{renderBilingualPhrase(buffered, isBilingualMode)}</span>;
}

export function renderInlineTokens(tokens: ReturnType<typeof tokenizeInline>, isBilingualMode = false): React.ReactNode {
  return tokens.map((tok, tIdx) => {
    if (tok.type === 'code') {
      return (
        <code
          key={tIdx}
          className="rounded border border-white/10 bg-[#09090b] px-1.5 py-0.5 font-mono text-[0.9em] text-zinc-100"
        >
          {tok.value}
        </code>
      );
    }
    if (tok.type === 'strong') {
      return (
        <strong key={tIdx} className="font-semibold text-white">
          {tok.value}
        </strong>
      );
    }
    if (tok.type === 'em') {
      return (
        <em key={tIdx} className="italic text-zinc-300">
          {tok.value}
        </em>
      );
    }
    if (isBilingualMode) {
      return <React.Fragment key={tIdx}>{renderBilingualPhrase(tok.value, true)}</React.Fragment>;
    }
    return <React.Fragment key={tIdx}>{highlightTech(tok.value)}</React.Fragment>;
  });
}
