(() => {
  "use strict";

  const WORD_RE = /[\p{L}\p{M}\p{N}]+(?:['’ʻʾʼ][\p{L}\p{M}\p{N}]+)*/gu;

  function tokenKey(value) {
    return String(value || "").normalize("NFC").toLocaleLowerCase("ru-RU");
  }

  function tokenize(text) {
    const value = String(text || "");
    return Array.from(value.matchAll(WORD_RE), (match) => ({
      start: match.index,
      end: match.index + match[0].length,
      raw: match[0],
      key: tokenKey(match[0]),
    }));
  }

  function selectedTokens(tokens, start, end) {
    const a = Math.max(0, Number(start) || 0);
    const b = Math.max(a, Number(end) || 0);
    return tokens.filter((token) => token.start < b && token.end > a);
  }

  function alignTokens(source, target) {
    if (!source.length || !target.length) return [];
    if (source.length === target.length && source.every((token, index) => token.key === target[index].key)) {
      return source.map((sourceToken, index) => ({ sourceToken, targetToken: target[index] }));
    }

    const table = Array.from({ length: source.length + 1 }, () => Array(target.length + 1).fill(0));
    for (let i = source.length - 1; i >= 0; i -= 1) {
      for (let j = target.length - 1; j >= 0; j -= 1) {
        table[i][j] = source[i].key === target[j].key
          ? 1 + table[i + 1][j + 1]
          : Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }

    const pairs = [];
    let i = 0;
    let j = 0;
    while (i < source.length && j < target.length) {
      if (source[i].key === target[j].key) {
        pairs.push({ sourceToken: source[i], targetToken: target[j] });
        i += 1;
        j += 1;
      } else if (table[i + 1][j] >= table[i][j + 1]) {
        i += 1;
      } else {
        j += 1;
      }
    }
    return pairs;
  }

  function hasVisualMarkup(mark) {
    return Boolean((Array.isArray(mark?.rules) && mark.rules.length) || mark?.accent || mark?.hidden);
  }

  function getSourceRange(text, sourceRange) {
    const length = String(text || "").length;
    const start = Math.max(0, Math.min(Number(sourceRange?.start) || 0, length));
    const rawEnd = sourceRange?.end;
    const requestedEnd = rawEnd == null || !Number.isFinite(Number(rawEnd)) ? length : Number(rawEnd);
    const end = Math.max(start, Math.min(requestedEnd, length));
    return { start, end };
  }

  function analyze(sourceText, sourceMarks, targetText, sourceRange) {
    const source = String(sourceText || "");
    const target = String(targetText || "");
    const range = getSourceRange(source, sourceRange || { start: 0, end: source.length });
    const selected = selectedTokens(tokenize(source), range.start, range.end);
    const targetTokens = tokenize(target);
    const pairs = alignTokens(selected, targetTokens);
    let skippedLength = 0;
    const safePairs = [];

    for (const pair of pairs) {
      if (pair.sourceToken.raw.length !== pair.targetToken.raw.length) {
        skippedLength += 1;
        continue;
      }
      const start = Math.max(range.start, pair.sourceToken.start);
      const end = Math.min(range.end, pair.sourceToken.end);
      if (end <= start) continue;
      const targetStart = pair.targetToken.start + start - pair.sourceToken.start;
      const targetEnd = pair.targetToken.start + end - pair.sourceToken.start;
      safePairs.push({ ...pair, sourceStart: start, sourceEnd: end, targetStart, targetEnd });
    }

    const marks = Array.isArray(sourceMarks) ? sourceMarks : [];
    const markedPairs = safePairs.filter((pair) =>
      marks.some((mark) => hasVisualMarkup(mark) && mark.start < pair.sourceEnd && mark.end > pair.sourceStart),
    );
    const skippedMarkedWords = pairs.filter((pair) =>
      pair.sourceToken.raw.length !== pair.targetToken.raw.length
        && marks.some((mark) => hasVisualMarkup(mark)
          && mark.start < Math.min(range.end, pair.sourceToken.end)
          && mark.end > Math.max(range.start, pair.sourceToken.start)),
    ).length;

    return {
      pairs: safePairs,
      sourceWords: selected.length,
      matchedWords: safePairs.length,
      markedWords: markedPairs.length,
      markedWordSamples: markedPairs.slice(0, 6).map((pair) => pair.sourceToken.raw),
      skippedLength,
      skippedMarkedWords,
    };
  }

  function subtractRange(mark, range) {
    if (mark.end <= range.start || mark.start >= range.end) return [mark];
    const pieces = [];
    if (mark.start < range.start) pieces.push({ ...mark, end: range.start });
    if (mark.note) {
      pieces.push({
        ...mark,
        start: Math.max(mark.start, range.start),
        end: Math.min(mark.end, range.end),
        rules: [],
        accent: false,
        hidden: false,
      });
    }
    if (mark.end > range.end) pieces.push({ ...mark, start: range.end });
    return pieces;
  }

  function meaningful(mark) {
    return hasVisualMarkup(mark) || Boolean(mark.note);
  }

  function copyMark(mark, start, end) {
    return {
      start,
      end,
      rules: Array.isArray(mark.rules) ? mark.rules.slice() : [],
      accent: Boolean(mark.accent),
      hidden: Boolean(mark.hidden),
    };
  }

  function transfer(sourceText, sourceMarks, targetText, targetMarks, sourceRange) {
    const target = String(targetText || "");
    const source = String(sourceText || "");
    const sourceMarkList = Array.isArray(sourceMarks) ? sourceMarks : [];
    const analysis = analyze(source, sourceMarkList, target, sourceRange);
    const originalTargetMarks = Array.isArray(targetMarks) ? targetMarks : [];
    if (!analysis.pairs.length) {
      return { ...analysis, marks: originalTargetMarks.map((mark) => ({ ...mark })) };
    }

    const clearRanges = [];
    const copiedMarks = [];
    for (const pair of analysis.pairs) {
      clearRanges.push({ start: pair.targetStart, end: pair.targetEnd });
      for (const mark of sourceMarkList) {
        const start = Math.max(mark.start, pair.sourceStart);
        const end = Math.min(mark.end, pair.sourceEnd);
        if (end <= start || !hasVisualMarkup(mark)) continue;
        copiedMarks.push(copyMark(
          mark,
          pair.targetToken.start + start - pair.sourceToken.start,
          pair.targetToken.start + end - pair.sourceToken.start,
        ));
      }
    }

    let nextMarks = originalTargetMarks.map((mark) => ({
      ...mark,
      rules: Array.isArray(mark.rules) ? mark.rules.slice() : [],
    }));
    for (const range of clearRanges) nextMarks = nextMarks.flatMap((mark) => subtractRange(mark, range));
    nextMarks = nextMarks.concat(copiedMarks).filter(meaningful)
      .sort((a, b) => a.start - b.start || a.end - b.end);
    return { ...analysis, marks: nextMarks };
  }

  window.TajweedMarkupTransfer = Object.freeze({ analyze, transfer });
})();
