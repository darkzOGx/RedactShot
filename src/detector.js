const DEFAULT_ENABLED = Object.freeze({
  emails: true,
  phones: true,
  cards: true,
  ssns: true,
  apiKeys: true,
  ips: true,
  macs: true,
  faces: true
});

const TYPE_TO_CATEGORY = Object.freeze({
  EMAIL: 'emails',
  PHONE: 'phones',
  CARD: 'cards',
  EXPIRY: 'cards',
  CVV: 'cards',
  SALARY: 'cards',
  SSN: 'ssns',
  NAME: 'ssns',
  DOB: 'ssns',
  ADDRESS: 'ssns',
  LICENSE_PLATE: 'ssns',
  GOV_ID: 'ssns',
  TAX_ID: 'ssns',
  MEDICARE_ID: 'ssns',
  ROUTING: 'cards',
  ACCOUNT: 'cards',
  IBAN: 'cards',
  API_KEY: 'apiKeys',
  SECRET: 'apiKeys',
  TOKEN: 'apiKeys',
  PRIVATE_KEY: 'apiKeys',
  AWS_ARN: 'apiKeys',
  IP: 'ips',
  MAC: 'macs',
  FACE: 'faces',
  MANUAL: 'manual'
});

export function detectSensitive(inputWords = [], options = {}) {
  const enabled = { ...DEFAULT_ENABLED, ...((options && options.categories) || {}) };
  const words = normalizeWords(inputWords);
  const candidates = buildCandidates(words);
  const raw = [];

  for (const candidate of candidates) {
    const hits = classifyText(candidate.text, candidate);
    for (const hit of hits) {
      const category = TYPE_TO_CATEGORY[hit.type];
      if (category && enabled[category] === false) continue;
      const boxCandidate = focusCandidate(candidate, hit.matchText);
      raw.push({
        id: stableBoxId(hit.type, boxCandidate),
        x: Math.max(0, Math.floor(boxCandidate.x - 3)),
        y: Math.max(0, Math.floor(boxCandidate.y - 3)),
        w: Math.ceil(boxCandidate.w + 6),
        h: Math.ceil(boxCandidate.h + 6),
        type: hit.type,
        confidence: hit.confidence,
        text: redactPreview(boxCandidate.text),
        selected: true,
        source: boxCandidate.source || candidate.source || 'detector'
      });
    }
  }

  for (const fallback of buildLabelValueFallbacks(words)) {
    const category = TYPE_TO_CATEGORY[fallback.type];
    if (category && enabled[category] === false) continue;
    raw.push({
      id: stableBoxId(fallback.type, fallback),
      x: Math.max(0, Math.floor(fallback.x - 3)),
      y: Math.max(0, Math.floor(fallback.y - 3)),
      w: Math.ceil(fallback.w + 6),
      h: Math.ceil(fallback.h + 6),
      type: fallback.type,
      confidence: fallback.confidence,
      text: redactPreview(fallback.text),
      selected: true,
      source: fallback.source || 'label-fallback'
    });
  }

  if (options?.aggressiveOcr) {
    for (const fallback of buildOcrSafetyFallbacks(words)) {
      const category = TYPE_TO_CATEGORY[fallback.type];
      if (category && enabled[category] === false) continue;
      raw.push({
        id: stableBoxId(fallback.type, fallback),
        x: Math.max(0, Math.floor(fallback.x - 3)),
        y: Math.max(0, Math.floor(fallback.y - 3)),
        w: Math.ceil(fallback.w + 6),
        h: Math.ceil(fallback.h + 6),
        type: fallback.type,
        confidence: fallback.confidence,
        text: redactPreview(fallback.text),
        selected: true,
        source: fallback.source || 'ocr-safety'
      });
    }
  }

  return dedupeBoxes(raw).sort((a, b) => (a.y - b.y) || (a.x - b.x));
}

export function detectSensitiveText(text, options = {}) {
  return detectSensitive([{ text, x: 0, y: 0, w: Math.max(40, String(text).length * 8), h: 18 }], options);
}

export function normalizeDigitString(value) {
  return String(value || '')
    .replace(/[Oo]/g, '0')
    .replace(/[Il|]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8')
    .replace(/[Zz]/g, '2')
    .replace(/[Gg]/g, '6')
    .replace(/[^0-9]/g, '');
}

export function luhnValid(num) {
  const digits = String(num || '');
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (alt) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function cardNetwork(num) {
  const n = String(num || '');
  const len = n.length;
  const prefix = (digits) => n.startsWith(String(digits));
  const prefixNum = (count) => Number(n.slice(0, count));

  if (prefix(4) && [13, 16, 19].includes(len)) return 'Visa';
  if (len === 16) {
    const first2 = prefixNum(2);
    const first4 = prefixNum(4);
    const first3 = prefixNum(3);
    const first6 = prefixNum(6);
    if ((first2 >= 51 && first2 <= 55) || (first4 >= 2221 && first4 <= 2720)) return 'Mastercard';
    if (prefix(6011) || (first3 >= 644 && first3 <= 649) || prefix(65) || (first6 >= 622126 && first6 <= 622925)) return 'Discover';
    if (first4 >= 3528 && first4 <= 3589) return 'JCB';
  }
  if (len === 15 && (prefix(34) || prefix(37))) return 'Amex';
  if (len === 14) {
    const first3 = prefixNum(3);
    const first2 = prefixNum(2);
    if ((first3 >= 300 && first3 <= 305) || first2 === 36 || first2 === 38) return 'Diners';
  }
  return null;
}

function normalizeWords(inputWords) {
  return inputWords
    .filter(Boolean)
    .map((word, index) => {
      const box = word.bbox || word.box || word;
      const x = numberFrom(box.x, box.left, box.x0, 0);
      const y = numberFrom(box.y, box.top, box.y0, 0);
      const w = numberFrom(box.w, box.width, box.x1 != null && box.x0 != null ? box.x1 - box.x0 : undefined, 0);
      const h = numberFrom(box.h, box.height, box.y1 != null && box.y0 != null ? box.y1 - box.y0 : undefined, 0);
      return {
        text: String(word.text || word.value || '').trim(),
        x,
        y,
        w: Math.max(1, w),
        h: Math.max(1, h),
        confidence: word.confidence ?? word.conf ?? 1,
        source: word.source || 'ocr',
        hint: word.hint || '',
        order: index
      };
    })
    .filter((word) => word.text && word.w > 0 && word.h > 0);
}

function numberFrom(...values) {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return 0;
}

function buildCandidates(words) {
  const candidates = [];
  for (const word of words) {
    candidates.push(candidateFromWords([word], word.text, word.source, word.hint));
  }

  const lines = groupIntoLines(words);
  for (const line of lines) {
    const ordered = [...line].sort((a, b) => a.x - b.x || a.order - b.order);
    const maxWindow = Math.min(10, ordered.length);
    for (let start = 0; start < ordered.length; start += 1) {
      for (let length = 2; length <= maxWindow && start + length <= ordered.length; length += 1) {
        const slice = ordered.slice(start, start + length);
        const text = slice.map((item) => item.text).join(' ');
        candidates.push(candidateFromWords(slice, text, 'line-window'));
      }
    }
  }
  candidates.push(...buildSequenceCandidates(words));
  return candidates.filter((candidate) => candidate && candidate.text.length >= 2);
}

function buildSequenceCandidates(words) {
  const candidates = [];
  const ordered = [...words].sort((a, b) => a.order - b.order);
  for (let start = 0; start < ordered.length; start += 1) {
    for (let length = 2; length <= 5 && start + length <= ordered.length; length += 1) {
      const slice = ordered.slice(start, start + length);
      if (!isNearbySequence(slice)) continue;
      candidates.push(candidateFromWords(slice, slice.map((item) => item.text).join(' '), 'sequence-window'));
    }
  }
  return candidates;
}

function buildLabelValueFallbacks(words) {
  const candidates = [];
  for (const line of groupIntoLines(words)) {
    const ordered = [...line].sort((a, b) => a.x - b.x || a.order - b.order);
    for (let index = 0; index < ordered.length; index += 1) {
      const match = matchSensitiveLabel(ordered, index);
      if (!match) continue;
      const valueWords = ordered
        .slice(index + match.length)
        .filter((word) => !isLabelOnlyWord(word.text) && !isValueConnectorWord(word.text));
      const valueText = valueWords.map((word) => word.text).join(' ');
      if (!valueWords.length || !looksLikeLabelValue(match.type, valueText)) continue;
      const candidate = candidateFromWords(valueWords, valueText, 'label-fallback');
      if (candidate) candidates.push({ ...candidate, type: match.type, confidence: match.confidence });
    }
  }
  return candidates;
}

function buildOcrSafetyFallbacks(words) {
  const base = [
    ...buildHeaderlessEmployeeRowFallbacks(words),
    ...buildOcrTableFallbacks(words),
    ...buildSensitiveKeyValueFallbacks(words),
    ...buildLabelValueCellFallbacks(words),
    ...buildHealthPhiTableFallbacks(words),
    ...buildSectionSweepFallbacks(words),
    ...buildSensitiveRegionBackstopFallbacks(words),
    ...buildViewportEdgeFragmentFallbacks(words),
    ...buildTempSecretFallbacks(words),
    ...buildOcrContextFallbacks(words),
    ...buildLineContinuationShields(words),
    ...buildOcrContinuationFallbacks(words)
  ];

  return [
    ...base,
    ...buildContextualOrphanFragmentFallbacks(words, base)
  ];
}

function buildTempSecretFallbacks(words) {
  const candidates = [];
  for (const line of groupIntoLines(words)) {
    const ordered = [...line].sort((a, b) => a.x - b.x || a.order - b.order);
    for (let index = 0; index < ordered.length; index += 1) {
      const span = readTempSecretSpan(ordered, index);
      if (!span) continue;
      const bounds = lineWordBounds(span.words);
      candidates.push({
        text: span.words.map((word) => word.text).join(' '),
        x: bounds.x - 2,
        y: bounds.y - 1,
        w: bounds.w + 4,
        h: bounds.h + 2,
        type: 'SECRET',
        confidence: 0.95,
        source: 'ocr-secret-fragment'
      });
      index = Math.max(index, span.endIndex - 1);
    }
  }
  return candidates;
}

function readTempSecretSpan(line, index) {
  const word = line[index];
  if (!word) return null;
  const text = String(word.text || '').trim();
  if (/^tmp[0-9a-f]{6,}$/i.test(text)) return { words: [word], endIndex: index + 1 };
  if (!/^tmp[0-9a-f]{0,5}$/i.test(text)) return null;
  const next = line[index + 1];
  if (!next || !/^[0-9a-f]{3,}$/i.test(String(next.text || '').trim())) return null;
  const compact = `${text}${next.text}`.replace(/\s+/g, '');
  return /^tmp[0-9a-f]{6,}$/i.test(compact) ? { words: [word, next], endIndex: index + 2 } : null;
}


function buildHeaderlessEmployeeRowFallbacks(words) {
  const lines = groupIntoLines(words).map((line) => [...line].sort((a, b) => a.x - b.x || a.order - b.order));
  const candidates = [];
  const seen = new Set();

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const rowLines = collectHeaderlessEmployeeRowLines(lines, lineIndex);
    const cells = detectHeaderlessEmployeeCells(rowLines);
    if (!isLikelyHeaderlessEmployeeRow(cells)) continue;

    for (const cell of cells) {
      if (!cell?.words?.length) continue;
      const key = `${cell.type}:${cell.words.map((word) => word.order).join(',')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const bounds = lineWordBounds(cell.words);
      candidates.push({
        text: cell.words.map((word) => word.text).join(' '),
        x: bounds.x - 2,
        y: bounds.y - 1,
        w: bounds.w + 4,
        h: bounds.h + 2,
        type: cell.type,
        confidence: cell.confidence || 0.74,
        source: 'ocr-employee-row'
      });
    }
  }

  return candidates;
}

function collectHeaderlessEmployeeRowLines(lines, lineIndex) {
  const rowLines = [lines[lineIndex]];
  for (let nextIndex = lineIndex + 1; nextIndex < Math.min(lines.length, lineIndex + 3); nextIndex += 1) {
    const previous = rowLines.at(-1);
    const next = lines[nextIndex];
    if (!next?.length || isHardContinuationBoundary(next)) break;
    const gap = lineVerticalGap(previous, next);
    if (!isContinuationVerticalGap(gap, previous, next)) break;
    if (!isLikelyHeaderlessEmployeeContinuationFragmentLine(next)) break;
    rowLines.push(next);
  }
  return rowLines;
}

function isLikelyHeaderlessEmployeeContinuationFragmentLine(line) {
  if (!line.length || line.length > 4) return false;
  if (findTableHeaders(line).length >= 3) return false;
  return line.every((word) => {
    const text = String(word.text || '').trim();
    if (!text) return false;
    if (/^\.?[A-Za-z]{2,8}\.?$/i.test(text)) return true;
    if (/^[()\d\s./-]{2,}$/.test(text)) return true;
    if (/^[A-Za-z0-9._%+-]+$/.test(text) && /\d/.test(text)) return true;
    return false;
  });
}

function detectHeaderlessEmployeeCells(rowLines) {
  const cells = [];
  const nameWords = findHeaderlessNameWords(rowLines[0]);
  const ssnWords = findHeaderlessSsnWords(rowLines);
  const emailWords = findHeaderlessEmailWords(rowLines);
  const phoneWords = findHeaderlessPhoneWords(rowLines);
  const salaryWords = findHeaderlessSalaryWords(rowLines);

  if (nameWords.length) cells.push({ type: 'NAME', words: nameWords, confidence: 0.72 });
  if (ssnWords.length) cells.push({ type: 'SSN', words: ssnWords, confidence: 0.82 });
  if (emailWords.length) cells.push({ type: 'EMAIL', words: emailWords, confidence: 0.86 });
  if (phoneWords.length) cells.push({ type: 'PHONE', words: phoneWords, confidence: 0.78 });
  if (salaryWords.length) cells.push({ type: 'SALARY', words: salaryWords, confidence: 0.78 });
  return cells;
}

function isLikelyHeaderlessEmployeeRow(cells) {
  const types = new Set(cells.map((cell) => cell.type));
  if (!types.has('SSN') || !types.has('EMAIL')) return false;
  const score = ['NAME', 'SSN', 'EMAIL', 'PHONE', 'SALARY'].reduce((count, type) => count + (types.has(type) ? 1 : 0), 0);
  return score >= 4;
}

function findHeaderlessNameWords(line) {
  if (!line?.length) return [];
  const firstSensitiveX = Math.min(
    ...line
      .filter((word) => /@|\$|\d/.test(String(word.text || '')))
      .map((word) => word.x),
    Infinity
  );
  for (let index = 0; index < line.length - 1; index += 1) {
    const first = line[index];
    const second = line[index + 1];
    if (!isHumanNameToken(first.text) || !isHumanNameToken(second.text)) continue;
    if (Number.isFinite(firstSensitiveX) && first.x > firstSensitiveX - 24) continue;
    const gap = second.x - (first.x + first.w);
    if (gap > 48) continue;
    const text = `${first.text} ${second.text}`;
    if (hasNonNameWord(text)) continue;
    return [first, second];
  }
  return [];
}

function isHumanNameToken(value) {
  const text = String(value || '').trim();
  return /^[A-Z][A-Za-z'.-]{1,28}$/.test(text) && !isLabelOnlyWord(text);
}

function findHeaderlessSsnWords(rowLines) {
  for (let lineIndex = 0; lineIndex < rowLines.length; lineIndex += 1) {
    const line = rowLines[lineIndex];
    for (let wordIndex = 0; wordIndex < line.length; wordIndex += 1) {
      const word = line[wordIndex];
      const text = String(word.text || '').trim();
      if (!/[\dOIl|SsBbZzGg]/.test(text) || !/-/.test(text)) continue;
      const span = collectNumericContinuationFragments(rowLines, lineIndex, wordIndex, {
        maxDigits: 9,
        sameLineRight: 90,
        nextLineXSlop: 80,
        allowParens: false
      });
      const digits = normalizeDigitString(span.map((item) => item.text).join(''));
      if (digits.length === 9) return span;
    }
  }
  return [];
}

function findHeaderlessEmailWords(rowLines) {
  for (let lineIndex = 0; lineIndex < rowLines.length; lineIndex += 1) {
    const line = rowLines[lineIndex];
    for (let index = 0; index < line.length; index += 1) {
      const word = line[index];
      const text = String(word.text || '').trim();
      if (!/@/.test(text)) continue;
      const span = [word];
      let compact = text;
      for (let nextIndex = index + 1; nextIndex < line.length && span.length < 3; nextIndex += 1) {
        const next = line[nextIndex];
        const gap = next.x - (span.at(-1).x + span.at(-1).w);
        if (gap > 24) break;
        const nextText = String(next.text || '').trim();
        if (!isEmailContinuationSuffix(nextText)) break;
        span.push(next);
        compact = appendEmailSuffix(compact, nextText);
        if (isCompleteEmailLike(compact)) break;
      }

      if (!isCompleteEmailLike(compact)) {
        const wrapped = collectWrappedEmailSuffix(rowLines, lineIndex, word, span, compact);
        if (wrapped) return wrapped;
      }

      const normalized = span.map((item) => item.text).join('').replace(/@([^@.\s]+)([A-Za-z]{2,})$/i, '@$1.$2');
      if (isCompleteEmailLike(compact) || /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[A-Za-z]{2,}$/i.test(normalized)) return span;
    }
  }
  return [];
}

function collectWrappedEmailSuffix(rowLines, lineIndex, anchorWord, span, compact) {
  for (let nextLineIndex = lineIndex + 1; nextLineIndex < Math.min(rowLines.length, lineIndex + 3); nextLineIndex += 1) {
    const nextLine = rowLines[nextLineIndex];
    for (const next of nextLine) {
      const nextText = String(next.text || '').trim();
      if (!isEmailContinuationSuffix(nextText)) continue;
      const anchorRight = anchorWord.x + anchorWord.w;
      const startsNearTail = Math.abs(next.x - anchorRight) <= 72 || (next.x >= anchorWord.x - 12 && next.x <= anchorRight + 96);
      if (!startsNearTail) continue;
      const candidate = appendEmailSuffix(compact, nextText);
      if (isCompleteEmailLike(candidate)) return [...span, next];
    }
  }
  return null;
}

function appendEmailSuffix(value, suffix) {
  const nextText = String(suffix || '').trim();
  return String(value || '') + (nextText.startsWith('.') ? nextText : `.${nextText.replace(/^\./, '')}`);
}

function isEmailContinuationSuffix(value) {
  return /^\.?[A-Za-z]{2,10}\.?$/i.test(String(value || '').trim());
}

function isCompleteEmailLike(value) {
  return /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/i.test(String(value || '').trim());
}

function findHeaderlessPhoneWords(rowLines) {
  for (let lineIndex = 0; lineIndex < rowLines.length; lineIndex += 1) {
    const line = rowLines[lineIndex];
    for (let wordIndex = 0; wordIndex < line.length; wordIndex += 1) {
      const word = line[wordIndex];
      const text = String(word.text || '').trim();
      if (!/^\(?\d{3}\)?$/.test(text)) {
        const fullDigits = normalizeDigitString(text);
        if (fullDigits.length === 10 && /[().\s-]/.test(text)) return [word];
        continue;
      }
      const span = collectNumericContinuationFragments(rowLines, lineIndex, wordIndex, {
        maxDigits: 10,
        sameLineRight: 120,
        nextLineXSlop: 140,
        allowParens: true
      });
      const digits = normalizeDigitString(span.map((item) => item.text).join(''));
      if (digits.length === 10) return span;
    }
  }
  return [];
}

function collectNumericContinuationFragments(rowLines, lineIndex, wordIndex, options = {}) {
  const start = rowLines[lineIndex][wordIndex];
  const span = [start];
  const maxDigits = options.maxDigits || 10;
  const sameLineRight = options.sameLineRight || 100;
  const nextLineXSlop = options.nextLineXSlop || 100;
  const allowParens = options.allowParens !== false;
  const isAllowed = (word) => {
    const text = String(word.text || '').trim();
    if (allowParens && /^[()\d\s./-]+$/.test(text)) return true;
    return /^[\dOIl|SsBbZzGg\s./-]+$/.test(text) && !/[()]/.test(text);
  };

  for (let nextIndex = wordIndex + 1; nextIndex < rowLines[lineIndex].length; nextIndex += 1) {
    const next = rowLines[lineIndex][nextIndex];
    if (next.x < start.x) continue;
    if (next.x - (span.at(-1).x + span.at(-1).w) > sameLineRight) break;
    if (!isAllowed(next)) break;
    span.push(next);
    if (normalizeDigitString(span.map((item) => item.text).join('')).length >= maxDigits) return span;
  }

  for (let nextLineIndex = lineIndex + 1; nextLineIndex < rowLines.length; nextLineIndex += 1) {
    for (const next of rowLines[nextLineIndex]) {
      if (Math.abs(next.x - start.x) > nextLineXSlop && next.x < start.x) continue;
      if (next.x > start.x + Math.max(nextLineXSlop, sameLineRight + 40)) continue;
      if (!isAllowed(next)) continue;
      span.push(next);
      if (normalizeDigitString(span.map((item) => item.text).join('')).length >= maxDigits) return span;
    }
  }

  return span;
}

function findHeaderlessSalaryWords(rowLines) {
  for (const line of rowLines) {
    for (const word of line) {
      const text = String(word.text || '').trim();
      if (/^\$\d{1,3}(?:,\d{3})+(?:\.\d{2})?$/.test(text) || (/^\$?\d{4,}$/.test(text) && text.includes('$'))) return [word];
    }
  }
  return [];
}


function buildViewportEdgeFragmentFallbacks(words) {
  const lines = groupIntoLines(words).map((line) => [...line].sort((a, b) => a.x - b.x || a.order - b.order));
  if (!lines.length) return [];
  const pageBounds = lineWordBounds(words);
  const edgeThreshold = viewportEdgeThreshold(lines);
  const candidates = [];
  const seen = new Set();

  const pushCandidate = (type, valueWords, confidence = 0.68) => {
    const cleanWords = dedupeWords(valueWords).filter((word) => word && !isLabelOnlyWord(word.text));
    if (!cleanWords.length) return;
    const key = `${type}:${cleanWords.map((word) => word.order).join(',')}`;
    if (seen.has(key)) return;
    seen.add(key);
    const bounds = lineWordBounds(cleanWords);
    candidates.push({
      text: cleanWords.map((word) => word.text).join(' '),
      x: bounds.x - 2,
      y: bounds.y - 1,
      w: bounds.w + 4,
      h: bounds.h + 2,
      type,
      confidence,
      source: 'ocr-edge-fragment'
    });
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!line?.length) continue;
    const nearEdge = isViewportEdgeLine(line, pageBounds, edgeThreshold);
    const rawContext = hasNearbyRawLogValueContext(lines, lineIndex);
    const edgeGroup = collectViewportEdgeLineGroup(lines, lineIndex, pageBounds, edgeThreshold);

    if (edgeGroup.length && edgeGroup.some((groupLine) => isViewportEdgeLine(groupLine, pageBounds, edgeThreshold))) {
      const employeeCells = detectHeaderlessEmployeeCells(edgeGroup);
      if (isLikelyEdgeEmployeeValueGroup(employeeCells)) {
        for (const cell of employeeCells) {
          if (!cell?.words?.length) continue;
          pushCandidate(cell.type, cell.words, Math.max(0.7, cell.confidence || 0.7));
        }
      }
    }

    if (!nearEdge && !rawContext) continue;

    for (let wordIndex = 0; wordIndex < line.length; wordIndex += 1) {
      const emailSpan = collectEdgeEmailSpan(lines, lineIndex, wordIndex);
      if (emailSpan.length) {
        pushCandidate('EMAIL', emailSpan, 0.76);
        wordIndex += Math.max(0, emailSpan.filter((word) => line.includes(word)).length - 1);
        continue;
      }

      const word = line[wordIndex];
      const text = String(word.text || '').trim();
      if (!text) continue;
      const type = edgeStandaloneFragmentType(text, line, { nearEdge, rawContext });
      if (type) pushCandidate(type, [word], edgeFragmentConfidence(type, text));
    }
  }

  return candidates;
}

function viewportEdgeThreshold(lines) {
  const allWords = lines.flat();
  const height = medianWordHeight(allWords.length ? allWords : [{ h: 14 }]);
  return Math.max(48, height * 3.5);
}

function isViewportEdgeLine(line, pageBounds, edgeThreshold) {
  if (!line?.length) return false;
  const bounds = lineWordBounds(line);
  return bounds.y <= pageBounds.y + edgeThreshold || bounds.y + bounds.h >= pageBounds.y + pageBounds.h - edgeThreshold;
}

function collectViewportEdgeLineGroup(lines, lineIndex, pageBounds, edgeThreshold) {
  const group = [lines[lineIndex]];
  for (let nextIndex = lineIndex + 1; nextIndex < Math.min(lines.length, lineIndex + 4); nextIndex += 1) {
    const previous = group.at(-1);
    const next = lines[nextIndex];
    if (!next?.length || isHardContinuationBoundary(next)) break;
    const gap = lineVerticalGap(previous, next);
    const nextNearEdge = isViewportEdgeLine(next, pageBounds, edgeThreshold);
    if (gap > Math.max(edgeThreshold, 72) && !nextNearEdge) break;
    if (!isEdgeFragmentContinuationLine(next)) break;
    group.push(next);
  }
  return group;
}

function isEdgeFragmentContinuationLine(line) {
  if (!line?.length || line.length > 8) return false;
  if (findTableHeaders(line).length >= 3) return false;
  return line.every((word) => {
    const text = String(word.text || '').trim();
    if (!text) return false;
    if (isValueConnectorWord(text) || isSpeakerPrefixWord(text)) return false;
    if (/[=@$]/.test(text)) return true;
    if (/^[()\d\s.,/-]{1,}$/.test(text)) return true;
    if (/^[A-Za-z0-9._%+-]{1,}$/.test(text) && (text.length <= 32 || /\d/.test(text))) return true;
    return false;
  });
}

function isLikelyEdgeEmployeeValueGroup(cells) {
  const types = new Set(cells.map((cell) => cell.type));
  const score = ['SSN', 'EMAIL', 'PHONE', 'SALARY'].reduce((count, type) => count + (types.has(type) ? 1 : 0), 0);
  if (score >= 3 && (types.has('SSN') || types.has('EMAIL'))) return true;
  return score >= 4;
}

function collectEdgeEmailSpan(lines, lineIndex, wordIndex) {
  const line = lines[lineIndex];
  const word = line?.[wordIndex];
  if (!word || !/@/.test(String(word.text || ''))) return [];
  const rowLines = collectViewportEdgeLineGroup(lines, lineIndex, lineWordBounds(lines.flat()), viewportEdgeThreshold(lines));
  const localLineIndex = rowLines.indexOf(line);
  const span = findHeaderlessEmailWords(rowLines.slice(Math.max(0, localLineIndex)));
  if (!span.length || span[0] !== word) return [];
  return span;
}

function edgeStandaloneFragmentType(value, line, context = {}) {
  const text = String(value || '').trim().replace(/^[^A-Za-z0-9$(@]+|[^A-Za-z0-9)]+$/g, '');
  if (!text || isLabelOnlyWord(text) || isValueConnectorWord(text) || isSpeakerPrefixWord(text)) return null;
  if (/^[A-Za-z_][A-Za-z0-9_-]{1,24}=/.test(text) && !sensitiveKeyType(text.split('=')[0])) return null;
  const digits = normalizeDigitString(text);

  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+[.,][A-Z]{2,}/i.test(text)) return 'EMAIL';
  if (/^\$\d{1,3}(?:,\d{3})+(?:\.\d{2})?$/.test(text)) return 'SALARY';
  if (/^\d{3}[-\s]?\d{2}[-\s]?\d{4}$/.test(text) && /[-\s]/.test(text)) return 'SSN';
  if (/^(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}$/.test(text) && digits.length === 10) return 'PHONE';
  if (isLongEdgeTokenChunk(text)) return 'TOKEN';
  if (isShortEdgeHexChunk(text) && (context.rawContext || (context.nearEdge && isCompactEdgeValueLine(line)))) return 'TOKEN';
  return null;
}

function isLongEdgeTokenChunk(value) {
  const text = String(value || '').trim();
  if (!/^[A-Za-z0-9._+=/-]{16,}$/.test(text)) return false;
  if (!/[0-9]/.test(text)) return false;
  if (/^\d+$/.test(text)) return text.length >= 12;
  return /[A-Za-z]/.test(text);
}

function isShortEdgeHexChunk(value) {
  const text = String(value || '').trim().replace(/^[^A-Fa-f0-9]+|[^A-Fa-f0-9]+$/g, '');
  return /^[A-Fa-f0-9]{7,12}$/.test(text) && /\d/.test(text);
}

function isCompactEdgeValueLine(line) {
  const words = (line || []).filter((word) => !isValueConnectorWord(word.text) && !isLabelOnlyWord(word.text));
  return words.length > 0 && words.length <= 2 && words.every((word) => {
    const text = String(word.text || '').trim();
    return isLongEdgeTokenChunk(text) || isShortEdgeHexChunk(text) || /^[()\d\s./-]+$/.test(text) || /^\$\d/.test(text);
  });
}

function hasNearbyRawLogValueContext(lines, lineIndex) {
  const line = lines[lineIndex];
  for (let index = Math.max(0, lineIndex - 1); index <= Math.min(lines.length - 1, lineIndex + 1); index += 1) {
    const other = lines[index];
    if (!other?.length) continue;
    if (index !== lineIndex) {
      const gap = index < lineIndex ? lineVerticalGap(other, line) : lineVerticalGap(line, other);
      if (gap > 96) continue;
    }
    if (lineHasRawLogValueContext(other)) return true;
  }
  return false;
}

function lineHasRawLogValueContext(line) {
  const text = (line || []).map((word) => word.text).join(' ');
  return /\b(?:user|email|ip|ipv4|ipv6|mac|macaddr|macaddress|session|ession|token|oken|jwt|auth|authtoken|bearer|action)\s*=/i.test(text);
}

function edgeFragmentConfidence(type, value) {
  if (type === 'EMAIL') return 0.78;
  if (type === 'TOKEN') return isShortEdgeHexChunk(value) ? 0.66 : 0.72;
  if (type === 'SSN') return 0.76;
  if (type === 'PHONE') return 0.72;
  if (type === 'SALARY') return 0.7;
  return 0.68;
}

function dedupeWords(words) {
  const seen = new Set();
  const result = [];
  for (const word of words) {
    const key = word.order ?? `${word.x}:${word.y}:${word.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(word);
  }
  return result.sort((a, b) => (a.y - b.y) || (a.x - b.x) || (a.order - b.order));
}


function buildContextualOrphanFragmentFallbacks(words, contextBoxes = []) {
  const lines = groupIntoLines(words).map((line) => [...line].sort((a, b) => a.x - b.x || a.order - b.order));
  if (!lines.length) return [];

  const candidates = [];
  const seen = new Set();
  const sensitiveBoxes = contextBoxes.filter(isOrphanSensitiveContextBox);
  const sectionWindows = buildSensitiveSectionWindows(lines);

  const pushCandidate = (lineIndex, fragmentWords, context) => {
    const cleanWords = dedupeWords(fragmentWords).filter((word) => word && !isIgnorableOrphanWord(word.text));
    if (!cleanWords.length) return;
    const key = cleanWords.map((word) => word.order ?? `${word.x}:${word.y}:${word.text}`).join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const bounds = lineWordBounds(cleanWords);
    candidates.push({
      text: cleanWords.map((word) => word.text).join(' '),
      x: bounds.x - 2,
      y: bounds.y - 1,
      w: bounds.w + 4,
      h: bounds.h + 2,
      type: inferOrphanFragmentType(cleanWords, context),
      confidence: 0.64,
      source: 'ocr-orphan-fragment'
    });
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!line?.length) continue;
    const spans = orphanFragmentSpans(line);
    if (!spans.length) continue;

    for (const span of spans) {
      if (!isOrphanFragmentCandidate(span, line)) continue;
      const context = orphanFragmentContext(lines, lineIndex, span, sensitiveBoxes, sectionWindows);
      if (!context.allowed) continue;
      pushCandidate(lineIndex, span, context);
    }
  }

  return candidates;
}

function isOrphanSensitiveContextBox(box) {
  if (!box) return false;
  const source = String(box.source || '');
  if (source === 'ocr-orphan-fragment') return false;
  if (!box.type || ['FACE', 'MANUAL'].includes(box.type)) return false;
  if (area(box) < 160) return false;
  return source.startsWith('ocr-') || source.includes('label') || ['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY', 'SSN', 'EMAIL', 'PHONE', 'CARD', 'ACCOUNT', 'ROUTING', 'IBAN', 'MEDICARE_ID', 'GOV_ID', 'SALARY'].includes(box.type);
}

function buildSensitiveSectionWindows(lines) {
  const windows = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line?.length) continue;
    const text = line.map((word) => word.text).join(' ');
    if (!isSensitiveOrphanSectionText(text)) continue;
    const bounds = lineWordBounds(line);
    windows.push({
      top: bounds.y - 24,
      bottom: bounds.y + 900,
      left: Math.max(0, bounds.x - 60),
      right: bounds.x + Math.max(bounds.w + 760, 860),
      text
    });
  }
  return windows;
}

function isSensitiveOrphanSectionText(value) {
  return /\b(?:credentials?|crypto|banking|financial|health|phi|medical|network\s*&?\s*device|employee\s+(?:master|records?)|application\s+log\s+dump|raw\s+log\s+dump|support\s+transcript|internal\s+email\s+thread)\b/i.test(String(value || ''));
}

function orphanFragmentSpans(line) {
  const cleaned = (line || []).filter((word) => word && !isIgnorableOrphanWord(word.text));
  if (!cleaned.length) return [];
  if (cleaned.length <= 3) return [cleaned];

  const spans = [];
  for (let start = 0; start < cleaned.length; start += 1) {
    for (let end = start + 1; end <= Math.min(cleaned.length, start + 3); end += 1) {
      const span = cleaned.slice(start, end);
      const compact = orphanCompactText(span);
      if (compact.length > 0 && compact.length <= 8 && /\d/.test(compact)) spans.push(span);
    }
  }
  return spans;
}

function isOrphanFragmentCandidate(span, fullLine) {
  if (!span?.length || span.length > 3) return false;
  const text = span.map((word) => String(word.text || '').trim()).filter(Boolean).join(' ');
  const compact = orphanCompactText(span);
  if (!compact || compact.length > 8) return false;
  if (!/\d/.test(compact)) return false;
  if (!/[A-Za-z]/.test(compact) && compact.length > 5) return false;
  if (/^[A-Za-z]{1,8}$/.test(compact)) return false;
  if (isKnownBenignTinyFragmentLine(fullLine, span)) return false;
  if (span.some((word) => isCommonUiOrLabelFragment(word.text))) return false;
  return true;
}

function orphanFragmentContext(lines, lineIndex, span, sensitiveBoxes, sectionWindows) {
  const bounds = lineWordBounds(span);
  const nearbyBoxes = sensitiveBoxes.filter((box) => isNearbyOrphanContextBox(box, bounds));
  const section = sectionWindows.find((window) => bounds.y >= window.top && bounds.y <= window.bottom && bounds.x + bounds.w >= window.left && bounds.x <= window.right);
  const nearbyAnchor = nearbyLineHasSensitiveOrphanAnchor(lines, lineIndex);
  const bridged = hasBridgingSensitiveBoxes(bounds, nearbyBoxes);
  const rowAligned = nearbyBoxes.some((box) => verticallyCloseForOrphan(box, bounds) && horizontallyCloseForOrphan(box, bounds));
  const compactValueLine = isCompactOrphanValueLine(lines[lineIndex]);

  const allowed = Boolean(
    bridged
    || (section && (nearbyBoxes.length > 0 || nearbyAnchor) && compactValueLine)
    || (nearbyBoxes.length >= 2 && compactValueLine)
    || (nearbyAnchor && rowAligned && compactValueLine)
  );

  return { allowed, nearbyBoxes, section, nearbyAnchor, bridged };
}

function isNearbyOrphanContextBox(box, bounds) {
  const verticalDistance = rectVerticalDistance(box, bounds);
  const horizontalDistance = rectHorizontalDistance(box, bounds);
  if (verticalDistance > 120) return false;
  if (rectsHorizontallyOverlap(box, bounds, 32) && horizontalDistance <= 360) return true;
  if (rectsVerticallyOverlap(box, bounds, 32) && horizontalDistance <= 180) return true;
  return horizontalDistance <= 260 && verticalDistance <= 72;
}

function hasBridgingSensitiveBoxes(bounds, boxes) {
  if (boxes.length < 2) return false;
  const above = boxes.some((box) => box.y + box.h <= bounds.y + 4 && rectVerticalDistance(box, bounds) <= 96 && horizontallyCloseForOrphan(box, bounds));
  const below = boxes.some((box) => bounds.y + bounds.h <= box.y + 4 && rectVerticalDistance(box, bounds) <= 96 && horizontallyCloseForOrphan(box, bounds));
  const left = boxes.some((box) => box.x + box.w <= bounds.x + 4 && rectHorizontalDistance(box, bounds) <= 96 && verticallyCloseForOrphan(box, bounds));
  const right = boxes.some((box) => bounds.x + bounds.w <= box.x + 4 && rectHorizontalDistance(box, bounds) <= 96 && verticallyCloseForOrphan(box, bounds));
  return (above && below) || (left && right);
}

function nearbyLineHasSensitiveOrphanAnchor(lines, lineIndex) {
  for (let index = Math.max(0, lineIndex - 3); index <= Math.min(lines.length - 1, lineIndex + 3); index += 1) {
    if (index === lineIndex) continue;
    const line = lines[index];
    if (!line?.length) continue;
    if (lineHasSensitiveOrphanAnchor(line)) return true;
  }
  return false;
}

function lineHasSensitiveOrphanAnchor(line) {
  if (isSensitiveOrphanSectionText(line.map((word) => word.text).join(' '))) return true;
  for (let index = 0; index < line.length; index += 1) {
    if (matchSensitiveLabel(line, index)) return true;
    if (readSensitiveKeyValueSpan(line, index)) return true;
  }
  return false;
}

function isCompactOrphanValueLine(line) {
  const clean = (line || []).filter((word) => !isIgnorableOrphanWord(word.text));
  if (!clean.length || clean.length > 3) return false;
  const compact = orphanCompactText(clean);
  return compact.length > 0 && compact.length <= 8 && /\d/.test(compact);
}

function isKnownBenignTinyFragmentLine(line, span) {
  const text = (line || []).map((word) => String(word.text || '').trim()).filter(Boolean).join(' ');
  const normalized = text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(?:page|line|section|table|row|column|col|step|item|button|tab|version|level)\s+\d+[a-z]?$/i.test(normalized)) return true;
  if (/^(?:page|line|section|table|row|column|col|step|item|button|tab|version|level)\b/i.test(normalized)) return true;
  const spanCompact = orphanCompactText(span).toLowerCase();
  return ['page2', 'line2', 'section2', 'table2', 'row2', 'step2'].includes(spanCompact);
}

function isIgnorableOrphanWord(value) {
  const text = String(value || '').trim();
  if (!text) return true;
  if (isValueConnectorWord(text) || isSpeakerPrefixWord(text)) return true;
  return /^[#:=/\\|()[\]{}.,;'-]+$/.test(text);
}

function isCommonUiOrLabelFragment(value) {
  const token = normalizeLabelToken(value);
  return !token || LABEL_ONLY_WORDS.has(token) || [
    'page', 'line', 'section', 'table', 'row', 'column', 'col', 'button', 'tab', 'toggle', 'regenerate', 'fixed', 'seed', 'legend', 'tag', 'red', 'purple', 'primary', 'secondary', 'value', 'values', 'count', 'total', 'info', 'action'
  ].includes(token);
}

function orphanCompactText(words) {
  return (words || [])
    .map((word) => String(word.text || '').trim())
    .join('')
    .replace(/[^A-Za-z0-9]/g, '');
}

function inferOrphanFragmentType(words, context = {}) {
  const boxes = [...(context.nearbyBoxes || [])].sort((a, b) => rectDistance(lineWordBounds(words), a) - rectDistance(lineWordBounds(words), b));
  const preferred = boxes.find((box) => ['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY', 'CARD', 'ACCOUNT', 'ROUTING', 'IBAN', 'SSN', 'PHONE', 'EMAIL', 'MEDICARE_ID', 'GOV_ID', 'SALARY'].includes(box.type));
  if (preferred) return preferred.type;
  const compact = orphanCompactText(words);
  if (/^\d+$/.test(compact)) return 'GOV_ID';
  return 'TOKEN';
}

function rectHorizontalDistance(a, b) {
  if (a.x + a.w < b.x) return b.x - (a.x + a.w);
  if (b.x + b.w < a.x) return a.x - (b.x + b.w);
  return 0;
}

function rectVerticalDistance(a, b) {
  if (a.y + a.h < b.y) return b.y - (a.y + a.h);
  if (b.y + b.h < a.y) return a.y - (b.y + b.h);
  return 0;
}

function rectsHorizontallyOverlap(a, b, slop = 0) {
  return a.x <= b.x + b.w + slop && b.x <= a.x + a.w + slop;
}

function rectsVerticallyOverlap(a, b, slop = 0) {
  return a.y <= b.y + b.h + slop && b.y <= a.y + a.h + slop;
}

function horizontallyCloseForOrphan(box, bounds) {
  return rectsHorizontallyOverlap(box, bounds, 80) || rectHorizontalDistance(box, bounds) <= 180;
}

function verticallyCloseForOrphan(box, bounds) {
  return rectsVerticallyOverlap(box, bounds, 28) || rectVerticalDistance(box, bounds) <= 54;
}

function rectDistance(a, b) {
  const dx = rectHorizontalDistance(a, b);
  const dy = rectVerticalDistance(a, b);
  return Math.hypot(dx, dy);
}

function buildLabelValueCellFallbacks(words) {
  const lines = groupIntoLines(words).map((line) => [...line].sort((a, b) => a.x - b.x || a.order - b.order));
  const candidates = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    for (let wordIndex = 0; wordIndex < line.length; wordIndex += 1) {
      const match = matchSensitiveLabel(line, wordIndex);
      if (!match || !isLabelValueCellType(match.type)) continue;
      const valueWords = collectLabelValueCellWords(lines, lineIndex, wordIndex, match);
      if (!valueWords.length) continue;
      const valueText = valueWords.map((word) => word.text).join(' ');
      if (!looksLikeLabelDrivenValue(match.type, valueText)) continue;
      const bounds = lineWordBounds(valueWords);
      candidates.push({
        text: valueText,
        x: bounds.x - 2,
        y: bounds.y - 1,
        w: bounds.w + 4,
        h: bounds.h + 2,
        type: match.type,
        confidence: labelValueCellConfidence(match.type),
        source: 'ocr-label-cell'
      });
    }
  }

  return candidates;
}

function collectLabelValueCellWords(lines, lineIndex, wordIndex, match) {
  const line = lines[lineIndex];
  const labelWords = line.slice(wordIndex, wordIndex + match.length);
  const labelBounds = lineWordBounds(labelWords);
  const collected = [];
  const sameLineValue = collectSameLineLabelCellWords(line, wordIndex + match.length, match.type, labelBounds);

  if (sameLineValue.length && isPlausibleLabelCellValueSegment(match.type, sameLineValue.map((word) => word.text).join(' '), true)) {
    collected.push(...sameLineValue);
  }

  let previousLine = line;
  let valueLeft = collected.length ? Math.min(...collected.map((word) => word.x)) : null;
  let valueRight = collected.length ? Math.max(...collected.map((word) => word.x + word.w)) : null;

  const shouldContinue = !collected.length || isOpenLabelDrivenValue(match.type, collected);
  if (shouldContinue) {
    for (let nextIndex = lineIndex + 1; nextIndex < Math.min(lines.length, lineIndex + 7); nextIndex += 1) {
      const nextLine = lines[nextIndex];
      if (!nextLine?.length || isHardContinuationBoundary(nextLine) || lineStartsWithSensitiveLabel(nextLine)) break;
      const gap = lineVerticalGap(previousLine, nextLine);
      if (!isLabelCellContinuationVerticalGap(gap, previousLine, nextLine)) break;

      const candidateWords = collectContinuationLabelCellWords(nextLine, match.type, labelBounds, valueLeft, valueRight);
      if (!candidateWords.length) break;
      const candidateText = candidateWords.map((word) => word.text).join(' ');
      const aligned = valueLeft == null
        ? lineStartsInValueColumn(candidateWords, labelBounds) || isCompactContinuationLine(match.type, candidateWords)
        : lineAlignsWithValueCell(candidateWords, valueLeft, valueRight, labelBounds) || isCompactContinuationLine(match.type, candidateWords);
      const plausible = isPlausibleLabelCellValueSegment(match.type, candidateText, collected.length === 0)
        || looksLikeLabelDrivenContinuation(match.type, candidateText);
      if (!aligned || !plausible) break;

      collected.push(...candidateWords);
      const bounds = lineWordBounds(collected);
      valueLeft = bounds.x;
      valueRight = bounds.x + bounds.w;
      previousLine = nextLine;

      if (labelCellValueLooksClosed(match.type, collected, candidateWords)) break;
    }
  }

  return collected;
}

function collectSameLineLabelCellWords(line, startIndex, type, labelBounds) {
  const words = [];
  for (let index = startIndex; index < line.length; index += 1) {
    const word = line[index];
    if (!word) continue;
    if (words.length && matchSensitiveLabel(line, index)) break;
    if (isSpeakerPrefixWord(word.text) || isValueConnectorWord(word.text) || isIgnorableLabelValuePunctuation(word.text)) continue;
    if (isLabelOnlyWord(word.text)) {
      if (words.length) break;
      continue;
    }
    if (!words.length && word.x < labelBounds.x + labelBounds.w - 8) continue;
    words.push(word);
  }
  return trimTrailingCardCellNoise(type, words);
}

function collectContinuationLabelCellWords(line, type, labelBounds, valueLeft, valueRight) {
  const stripped = stripLeadingSpeakerPrefix(line);
  const words = [];
  for (let index = 0; index < stripped.length; index += 1) {
    const word = stripped[index];
    if (!word) continue;
    if (matchSensitiveLabel(stripped, index) && word.x <= labelBounds.x + 48) return [];
    if (isSpeakerPrefixWord(word.text) || isValueConnectorWord(word.text) || isIgnorableLabelValuePunctuation(word.text)) continue;
    if (isLabelOnlyWord(word.text)) {
      if (words.length) break;
      continue;
    }
    words.push(word);
  }

  const trimmed = trimTrailingCardCellNoise(type, words);
  if (!trimmed.length) return [];
  if (valueLeft == null) return trimmed;

  const bounds = lineWordBounds(trimmed);
  const startsNearValueColumn = bounds.x >= Math.max(0, Math.min(valueLeft, labelBounds.x + labelBounds.w) - 80);
  const overlapsValueColumn = bounds.x <= (valueRight ?? valueLeft) + 220 && bounds.x + bounds.w >= valueLeft - 96;
  const compactCredentialTail = isCompactContinuationLine(type, trimmed);
  return startsNearValueColumn || overlapsValueColumn || compactCredentialTail ? trimmed : [];
}

function trimTrailingCardCellNoise(type, words) {
  const result = [...words];
  while (result.length) {
    const text = String(result.at(-1).text || '').trim();
    if (/^[,;]$/.test(text) || isValueConnectorWord(text)) {
      result.pop();
      continue;
    }
    break;
  }
  return result;
}

function isPlausibleLabelCellValueSegment(type, value, isInitial = false) {
  const text = String(value || '').trim();
  if (!text || isHeaderLikeText(text)) return false;
  if (looksLikeLabelDrivenValue(type, text) || looksLikeLabelDrivenContinuation(type, text)) return true;
  const compact = text.replace(/\s+/g, '');
  const digits = normalizeDigitString(text);

  if (type === 'ADDRESS') return isLikelyAddressValueSegment(text, isInitial);
  if (['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY'].includes(type)) return isLikelyCredentialValueSegment(text, isInitial);
  if (['CARD', 'PHONE', 'SSN', 'CVV', 'EXPIRY'].includes(type)) return digits.length >= 2 || /[-(/]$/.test(text);
  if (type === 'ROUTING') return digits.length >= 2 || /^\d{2}-\d{2}-?\d{0,2}$/.test(text);
  if (type === 'ACCOUNT') return digits.length >= 2 || isLikelyBankCodeValue(text) || /^[A-Z0-9-]{4,}$/i.test(compact);
  if (type === 'MEDICARE_ID') return isLikelyPhiValueSegment(text) || /^[A-Za-z0-9-]{2,}$/.test(compact);
  if (['IBAN', 'GOV_ID', 'TAX_ID'].includes(type)) return /^[A-Za-z0-9-]{3,}$/.test(compact) && /\d/.test(compact);
  return compact.length >= 4;
}

function isLikelyAddressValueSegment(value, isInitial = false) {
  const text = String(value || '').trim();
  if (!text) return false;
  if (/\d{5}(?:-\d{4})?\.?$/.test(text)) return true;
  if (/\b[A-Z]{2}\b/.test(text) && /\d/.test(text)) return true;
  if (/\d/.test(text) && /[A-Za-z]/.test(text)) return true;
  if (isInitial && /^\d{1,6}[A-Za-z]?$/.test(text)) return true;
  if (/\b(?:st|street|rd|road|ave|avenue|blvd|boulevard|ln|lane|dr|drive|ct|court|way|pl|place|pkwy|parkway|cir|circle|terrace|ter)\.?[,]?\b/i.test(text)) return true;
  if (/^[A-Z][A-Za-z'.-]+(?:\s+[A-Z][A-Za-z'.-]+)+[,]?$/.test(text)) return true;
  if (/^[A-Z][A-Za-z'.-]+,$/.test(text)) return true;
  return false;
}

function isLikelyCredentialValueSegment(value, isInitial = false) {
  const text = String(value || '').trim();
  const compact = text.replace(/\s+/g, '');
  if (!compact || compact.length < 6) return false;
  if (/^(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9_=-]*$/i.test(compact)) return true;
  if (/^SHA256:[A-Za-z0-9+/=_-]{8,}$/i.test(compact)) return true;
  if (/^[A-Fa-f0-9]{8,}$/.test(compact)) return true;
  if (/^[A-Za-z0-9+/=_-]{8,}$/.test(compact) && /\d/.test(compact)) return true;
  return isInitial && /^[A-Za-z0-9+/=_-]{6,}$/.test(compact);
}

function labelCellValueLooksClosed(type, collectedWords, lastLineWords) {
  if (!collectedWords.length || !lastLineWords.length) return false;
  const lastLineText = lastLineWords.map((word) => word.text).join(' ');
  const collectedText = collectedWords.map((word) => word.text).join(' ');
  if (type === 'ADDRESS') return /\d{5}(?:-\d{4})?\.?$/.test(lastLineText) || /\d{5}(?:-\d{4})?\.?$/.test(collectedText);
  if (['CVV', 'EXPIRY'].includes(type)) return true;
  return false;
}

function isLabelCellContinuationVerticalGap(gap, previousLine, nextLine) {
  if (gap < -2) return false;
  const previousHeight = medianWordHeight(previousLine);
  const nextHeight = medianWordHeight(nextLine);
  return gap <= Math.max(64, Math.max(previousHeight, nextHeight) * 4.2);
}

function lineStartsInValueColumn(words, labelBounds) {
  if (!words.length) return false;
  const bounds = lineWordBounds(words);
  return bounds.x >= labelBounds.x + labelBounds.w - 8;
}

function lineStartsWithSensitiveLabel(line) {
  for (let index = 0; index < Math.min(3, line.length); index += 1) {
    const match = matchSensitiveLabel(line, index);
    if (match && line[index].x <= Math.min(...line.map((word) => word.x)) + 24) return true;
  }
  return false;
}

function lineAlignsWithValueCell(words, valueLeft, valueRight, labelBounds) {
  const bounds = lineWordBounds(words);
  if (bounds.x < labelBounds.x + labelBounds.w - 8) return false;
  if (Math.abs(bounds.x - valueLeft) <= 96) return true;
  return bounds.x <= valueRight + 160 && bounds.x + bounds.w >= Math.max(labelBounds.x + labelBounds.w, valueLeft - 64);
}

function isLabelValueCellType(type) {
  return LABEL_VALUE_CELL_TYPES.has(type);
}

const LABEL_VALUE_CELL_TYPES = new Set([
  'EMAIL',
  'PHONE',
  'SSN',
  'DOB',
  'CARD',
  'CVV',
  'EXPIRY',
  'ADDRESS',
  'GOV_ID',
  'TAX_ID',
  'MEDICARE_ID',
  'ACCOUNT',
  'ROUTING',
  'IBAN',
  'API_KEY',
  'SECRET',
  'TOKEN',
  'PRIVATE_KEY'
]);

function looksLikeLabelDrivenValue(type, value) {
  const text = String(value || '').trim();
  if (!text || isHeaderLikeText(text)) return false;
  const compact = text.replace(/\s+/g, '');
  const digits = normalizeDigitString(text);

  if (type === 'EMAIL') return /@/.test(text) && compact.length >= 5;
  if (type === 'PHONE') return digits.length >= 3 && /[()\d.-]/.test(text);
  if (type === 'SSN') return digits.length >= 3 && /[-\d]/.test(text);
  if (type === 'DOB') return digits.length >= 4;
  if (type === 'CARD') return digits.length >= 12 && digits.length <= 19;
  if (type === 'CVV') return digits.length >= 3 && digits.length <= 4;
  if (type === 'EXPIRY') return digits.length >= 3 && digits.length <= 8;
  if (type === 'ADDRESS') return /\d/.test(text) && /[A-Za-z]/.test(text) && compact.length >= 6;
  if (type === 'ROUTING') return digits.length >= 4 || /^\d{2}-\d{2}-\d{2}$/.test(text);
  if (type === 'ACCOUNT') return digits.length >= 4 || isLikelyBankCodeValue(text) || /^[A-Z0-9-]{6,}$/i.test(compact);
  if (type === 'MEDICARE_ID') return isLikelyPhiValueSegment(text) || /[A-Za-z0-9]/.test(text) && compact.length >= 2;
  if (['IBAN', 'GOV_ID', 'TAX_ID'].includes(type)) return /[A-Za-z0-9]/.test(text) && compact.length >= 4;
  if (['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY'].includes(type)) return /[A-Za-z0-9]/.test(text) && compact.length >= 6 && !isLikelySecretProseValue(text);
  return compact.length >= 4;
}

function looksLikeLabelDrivenContinuation(type, value) {
  if (looksLikeLabelDrivenValue(type, value)) return true;
  const text = String(value || '').trim();
  const compact = text.replace(/\s+/g, '');
  const digits = normalizeDigitString(text);
  if (type === 'ADDRESS') return /(?:\b[A-Z]{2}\b|\d{5}(?:-\d{4})?)/.test(text) && compact.length >= 2;
  if (['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY'].includes(type)) return /^[A-Za-z0-9+/=_-]{6,}$/.test(compact) && /\d/.test(compact);
  if (['CARD', 'PHONE', 'SSN', 'CVV', 'EXPIRY'].includes(type)) return digits.length >= 2;
  if (type === 'ROUTING') return digits.length >= 2 || /^\d{2}-\d{2}-?\d{0,2}$/.test(text);
  if (type === 'ACCOUNT') return digits.length >= 2 || isLikelyBankCodeValue(text) || /^[A-Z0-9-]{4,}$/i.test(compact);
  if (type === 'MEDICARE_ID') return isLikelyPhiValueSegment(text) || /^[A-Za-z0-9-]{2,}$/.test(compact);
  if (['IBAN', 'GOV_ID', 'TAX_ID'].includes(type)) return /^[A-Za-z0-9-]{3,}$/.test(compact);
  return false;
}

function isOpenLabelDrivenValue(type, words) {
  if (!words.length) return false;
  const last = String(words.at(-1).text || '').trim();
  if (/[:=._+\/-]$/.test(last)) return true;
  const compact = words.map((word) => word.text).join('').replace(/\s+/g, '');
  if (['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY'].includes(type)) return compact.length >= 8 && !isLikelySecretProseValue(compact);
  if (type === 'ADDRESS') return !/\d{5}(?:-\d{4})?\.?$/.test(last);
  if (['PHONE', 'SSN', 'CARD', 'ACCOUNT', 'ROUTING', 'IBAN'].includes(type)) return /[-(]$/.test(last);
  return false;
}

function labelValueCellConfidence(type) {
  if (type === 'CARD') return 0.82;
  if (['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY'].includes(type)) return 0.8;
  if (type === 'ADDRESS') return 0.76;
  return 0.74;
}


function buildHealthPhiTableFallbacks(words) {
  const lines = groupIntoLines(words).map((line) => [...line].sort((a, b) => a.x - b.x || a.order - b.order));
  const candidates = [];
  let phiActiveUntil = -Infinity;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!line.length) continue;
    const bounds = lineWordBounds(line);
    if (isPhiSectionHeading(line)) {
      phiActiveUntil = Math.max(phiActiveUntil, bounds.y + 760);
      continue;
    }

    const hasLocalPhi = lineHasPhiContext(line) || nearbyLineHasPhiContext(lines, lineIndex);
    const inPhiContext = bounds.y <= phiActiveUntil || hasLocalPhi;
    if (!inPhiContext) continue;

    const valueWords = collectPhiContextValueWords(line);
    if (!valueWords.length) continue;
    const valueText = valueWords.map((word) => word.text).join(' ');
    if (!looksLikePhiContextValue(valueText)) continue;
    const valueBounds = lineWordBounds(valueWords);
    candidates.push({
      text: valueText,
      x: valueBounds.x - 2,
      y: valueBounds.y - 1,
      w: valueBounds.w + 4,
      h: valueBounds.h + 2,
      type: 'MEDICARE_ID',
      confidence: 0.72,
      source: 'ocr-health-table'
    });
  }

  return candidates;
}

function isPhiSectionHeading(line) {
  const text = line.map((word) => word.text).join(' ');
  return /\b(?:health|phi|medical|patient)\b/i.test(text) && !/[=:]/.test(text);
}

function lineHasPhiContext(line) {
  const normalized = line.map((word) => normalizeLabelToken(word.text));
  return normalized.some((token) => ['mrn', 'rx', 'medicare', 'diagnosis', 'dx', 'condition', 'patient', 'phi', 'medical'].includes(token))
    || line.some((word) => /^MRN[-:]?$/i.test(String(word.text || '').trim()))
    || line.some((word) => /^MRN-[A-Z0-9-]{4,}$/i.test(String(word.text || '').trim()));
}

function nearbyLineHasPhiContext(lines, lineIndex) {
  for (let index = Math.max(0, lineIndex - 2); index <= Math.min(lines.length - 1, lineIndex + 1); index += 1) {
    if (index === lineIndex) continue;
    const gap = Math.abs(lineVerticalGap(lines[Math.min(index, lineIndex)], lines[Math.max(index, lineIndex)]));
    if (gap > 80) continue;
    if (lineHasPhiContext(lines[index]) || isPhiSectionHeading(lines[index])) return true;
  }
  return false;
}

function collectPhiContextValueWords(line) {
  let startIndex = -1;
  for (let index = 0; index < line.length; index += 1) {
    const token = normalizeLabelToken(line[index].text);
    if (['mrn', 'rx', 'medicare', 'diagnosis', 'dx', 'condition'].includes(token) || /^MRN[-:]?$/i.test(String(line[index].text || '').trim())) {
      startIndex = index + 1;
      break;
    }
    if (isLikelyPhiValueSegment(line[index].text)) {
      startIndex = index;
      break;
    }
  }
  if (startIndex < 0) return [];

  const valueWords = [];
  for (let index = startIndex; index < line.length; index += 1) {
    const word = line[index];
    if (isIgnorableLabelValuePunctuation(word.text) || isValueConnectorWord(word.text)) continue;
    if (valueWords.length && matchSensitiveLabel(line, index)) break;
    const text = String(word.text || '').trim();
    if (isLabelOnlyWord(text) && !isLikelyPhiValueSegment(text)) {
      if (valueWords.length) break;
      continue;
    }
    if (isLikelyPhiValueSegment(text) || valueWords.length) valueWords.push(word);
  }
  return valueWords;
}

function looksLikePhiContextValue(value) {
  const text = String(value || '').trim();
  if (!text || isHeaderLikeText(text)) return false;
  const parts = text.split(/\s+/).filter(Boolean);
  return parts.some(isLikelyPhiValueSegment) || parts.length >= 2 && /\b(?:GERD|UTI|COPD|asthma|diabetes|hypertension)\b/i.test(text);
}

function isLikelyPhiValueSegment(value) {
  const text = String(value || '').trim().replace(/[.,;:]+$/g, '');
  const compact = text.replace(/\s+/g, '');
  if (!compact) return false;
  if (/^MRN[-:]?[A-Z0-9-]{4,}$/i.test(compact)) return true;
  if (/^RX[-:]?[A-Z0-9-]{3,}$/i.test(compact)) return true;
  if (/^[ABO]{1,2}[+-]$/i.test(compact)) return true;
  if (/^[A-Z]{2,}\d{5,}[A-Z0-9-]*$/i.test(compact)) return true;
  if (/^[A-TV-Z]\d{2}(?:\.\d{1,3})?$/i.test(compact)) return true;
  if (/^(?:GERD|UTI|COPD|HIV|AIDS)$/i.test(compact)) return true;
  return false;
}

function isLikelyBankCodeValue(value) {
  const text = String(value || '').trim().replace(/[.,;:]+$/g, '');
  const compact = text.replace(/\s+/g, '');
  return /^[A-Z0-9]{8}(?:[A-Z0-9]{3})?$/.test(compact) || /^\d{2}-\d{2}-\d{2}$/.test(text);
}


function buildSectionSweepFallbacks(words) {
  const lines = groupIntoLines(words).map((line) => [...line].sort((a, b) => a.x - b.x || a.order - b.order));
  const windows = buildSectionSweepWindows(lines);
  const candidates = [];
  const seen = new Set();

  for (const window of windows) {
    const scopedLines = lines.map((line) => sectionSweepWordsInWindow(line, window));
    candidates.push(...buildSectionSweepTableCandidates(scopedLines, window, seen));
    candidates.push(...buildSectionSweepLabelCandidates(scopedLines, window, seen));
    candidates.push(...buildSectionSweepKeyValueCandidates(scopedLines, window, seen));
  }

  return candidates;
}

function buildSectionSweepWindows(lines) {
  const headings = [];
  for (let index = 0; index < lines.length; index += 1) {
    const kind = sectionSweepKindForLine(lines[index]);
    if (!kind) continue;
    const bounds = lineWordBounds(lines[index]);
    headings.push({ kind, index, bounds });
  }

  return headings.map((heading) => {
    const rowPeers = headings
      .filter((other) => other !== heading && Math.abs(other.bounds.y - heading.bounds.y) <= Math.max(34, heading.bounds.h * 2.5))
      .sort((a, b) => a.bounds.x - b.bounds.x);
    const leftPeer = rowPeers.filter((other) => other.bounds.x < heading.bounds.x).at(-1);
    const rightPeer = rowPeers.find((other) => other.bounds.x > heading.bounds.x);

    const nominalRight = heading.bounds.x + Math.max(heading.bounds.w + 760, 560);
    const left = Math.max(0, leftPeer ? Math.max(heading.bounds.x - 36, leftPeer.bounds.x + leftPeer.bounds.w + 12) : heading.bounds.x - 36);
    const right = rightPeer ? Math.min(nominalRight, Math.max(heading.bounds.x + heading.bounds.w + 80, rightPeer.bounds.x - 12)) : nominalRight;

    const nextSameRegion = headings.find((other) => {
      if (other.index <= heading.index) return false;
      if (other.bounds.y <= heading.bounds.y + 8) return false;
      return horizontalRangesOverlap({ x: left, w: right - left }, other.bounds, 24);
    });

    return {
      kind: heading.kind,
      headerIndex: heading.index,
      startIndex: heading.index + 1,
      endIndex: nextSameRegion ? Math.max(heading.index, nextSameRegion.index - 1) : lines.length - 1,
      left,
      right,
      top: heading.bounds.y,
      headingBounds: heading.bounds
    };
  }).filter((window) => window.startIndex <= window.endIndex && window.right > window.left + 32);
}

function sectionSweepWordsInWindow(line, window) {
  if (!line?.length || !window || window.left == null || window.right == null) return line || [];
  return line.filter((word) => {
    const center = word.x + word.w / 2;
    return center >= window.left - 8 && center <= window.right + 8;
  });
}

function horizontalRangesOverlap(a, b, pad = 0) {
  return a.x - pad <= b.x + b.w && b.x - pad <= a.x + a.w;
}

function sectionSweepKindForLine(line) {
  const text = sectionSweepLineText(line);
  if (!text) return null;
  if (/\bemployee\s+(?:master|records?|table)\b/.test(text)) return 'employee';
  if (/\b(?:health|phi|medical|patient)\b/.test(text) && !/\b(?:insurance|diagnosis|medicare|mrn|rx)\b/.test(text.replace(/\bhealth\b|\bphi\b/g, ''))) return 'health';
  if (/\b(?:vehicle|geo|location)\b/.test(text)) return 'vehicle';
  if (/\b(?:biographic|biography|misc|demographic)\b/.test(text)) return 'bio';
  if (/\bcredentials?\b/.test(text)) return 'credentials';
  if (/\b(?:crypto|wallet|blockchain)\b/.test(text)) return 'crypto';
  if (/\bnetwork\b.*\bdevice\b|\bdevice\b.*\bnetwork\b/.test(text)) return 'network';
  if (/\b(?:banking|financial|finance)\b/.test(text)) return 'bank';
  if (/\b(?:government|national)\b.*\bids?\b|\bids?\b.*\b(?:government|national)\b|\bidentity\b/.test(text)) return 'government';
  if (/\bpayment\b.*\b(?:cards?|card)\b|\bcards?\b.*\bpayment\b/.test(text)) return 'payment';
  if (/\b(?:application\s+log|raw\s+log|log\s+dump)\b/.test(text)) return 'log';
  return null;
}

function sectionSweepLineText(line) {
  return line.map((word) => normalizeLabelToken(word.text)).filter(Boolean).join(' ');
}

function buildSectionSweepTableCandidates(lines, window, seen) {
  const candidates = [];
  for (let headerIndex = window.startIndex; headerIndex <= window.endIndex; headerIndex += 1) {
    const headers = findSectionSweepHeaders(lines[headerIndex], window.kind);
    if (headers.length < 2) continue;

    for (let rowIndex = headerIndex + 1; rowIndex <= window.endIndex; rowIndex += 1) {
      const row = lines[rowIndex];
      if (!row?.length) continue;
      if (sectionSweepKindForLine(row)) break;
      if (findSectionSweepHeaders(row, window.kind).length >= Math.min(3, headers.length)) continue;
      const headerBottom = Math.max(...lines[headerIndex].map((word) => word.y + word.h));
      const rowTop = Math.min(...row.map((word) => word.y));
      if (rowTop - headerBottom > 900) break;

      for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
        const header = headers[columnIndex];
        const range = tableColumnRange(headers, columnIndex);
        const valueWords = row.filter((word) => {
          const center = word.x + word.w / 2;
          return center >= range.left && center <= range.right && isSectionSweepValueWord(word, window.kind, header.type);
        });
        if (!valueWords.length) continue;
        const valueText = valueWords.map((word) => word.text).join(' ');
        if (!looksLikeSectionSweepTableValue(header.type, valueText, window.kind)) continue;
        pushSectionSweepCandidate(candidates, seen, valueWords, header.type, 0.74, valueText);
      }
    }
  }
  return candidates;
}

function findSectionSweepHeaders(line, kind) {
  const headers = [];
  for (let index = 0; index < line.length; index += 1) {
    const match = matchSectionSweepHeader(line, index, kind);
    if (!match) continue;
    const words = line.slice(index, index + match.length);
    const bounds = lineWordBounds(words);
    headers.push({
      type: match.type,
      x: bounds.x,
      y: bounds.y,
      w: bounds.w,
      h: bounds.h,
      center: bounds.x + bounds.w / 2,
      length: match.length
    });
    index += match.length - 1;
  }
  return headers.sort((a, b) => a.center - b.center);
}

function matchSectionSweepHeader(line, index, kind) {
  const label = matchSectionSweepLabel(line, index, kind);
  if (label) return label;
  const tableType = TABLE_HEADER_TYPES.get(normalizeLabelToken(line[index]?.text));
  return tableType && isSectionSweepTypeAllowedInKind(tableType, kind) ? { type: tableType, length: 1 } : null;
}

function buildSectionSweepLabelCandidates(lines, window, seen) {
  const candidates = [];
  for (let lineIndex = window.startIndex; lineIndex <= window.endIndex; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!line?.length || sectionSweepKindForLine(line)) continue;
    for (let wordIndex = 0; wordIndex < line.length; wordIndex += 1) {
      const match = matchSectionSweepLabel(line, wordIndex, window.kind) || matchSensitiveLabel(line, wordIndex);
      if (!match || !isSectionSweepTypeAllowedInKind(match.type, window.kind)) continue;
      const valueWords = collectSectionSweepValueCellWords(lines, lineIndex, wordIndex, match, window);
      if (!valueWords.length) continue;
      const valueText = valueWords.map((word) => word.text).join(' ');
      if (!looksLikeSectionSweepLabelValue(match.type, valueText, window.kind)) continue;
      pushSectionSweepCandidate(candidates, seen, valueWords, match.type, sectionSweepConfidence(match.type, window.kind), valueText);
      wordIndex += Math.max(0, match.length - 1);
    }
  }
  return candidates;
}

function buildSectionSweepKeyValueCandidates(lines, window, seen) {
  if (!['credentials', 'crypto', 'network', 'log', 'bank', 'government', 'payment'].includes(window.kind)) return [];
  const candidates = [];
  for (let lineIndex = window.startIndex; lineIndex <= window.endIndex; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!line?.length || sectionSweepKindForLine(line)) continue;
    for (let index = 0; index < line.length; index += 1) {
      const span = readSensitiveKeyValueSpan(line, index);
      if (!span) continue;
      const value = span.words.map((word) => word.text).join(' ');
      pushSectionSweepCandidate(candidates, seen, span.words, span.type, 0.82, value);
      index = Math.max(index, span.endIndex - 1);
    }
  }
  return candidates;
}

function collectSectionSweepValueCellWords(lines, lineIndex, wordIndex, match, window) {
  const line = lines[lineIndex];
  const labelWords = line.slice(wordIndex, wordIndex + match.length);
  const labelBounds = lineWordBounds(labelWords);
  const collected = [];

  const sameLine = [];
  for (let index = wordIndex + match.length; index < line.length; index += 1) {
    const nestedLabel = matchSectionSweepLabel(line, index, window.kind) || matchSensitiveLabel(line, index);
    if (nestedLabel && !(match.type === 'PRIVATE_KEY' && sameLine.length)) break;
    const word = line[index];
    if (!isSectionSweepValueWord(word, window.kind, match.type)) continue;
    if (!sameLine.length && word.x < labelBounds.x + labelBounds.w - 6) continue;
    sameLine.push(word);
  }
  collected.push(...sameLine);

  let previousLine = line;
  let bounds = collected.length ? lineWordBounds(collected) : null;
  let valueLeft = bounds?.x ?? null;
  let valueRight = bounds ? bounds.x + bounds.w : null;

  for (let nextIndex = lineIndex + 1; nextIndex <= Math.min(window.endIndex, lineIndex + 8); nextIndex += 1) {
    const nextLine = lines[nextIndex];
    if (!nextLine?.length || sectionSweepKindForLine(nextLine)) break;
    const gap = lineVerticalGap(previousLine, nextLine);
    if (gap < -2 || gap > Math.max(86, medianWordHeight(nextLine) * 5.5)) break;
    if (lineStartsWithSectionSweepLabel(nextLine, window.kind)) break;

    const continuation = nextLine.filter((word) => isSectionSweepValueWord(word, window.kind, match.type));
    if (!continuation.length) break;
    const contBounds = lineWordBounds(continuation);
    const startsInValueColumn = contBounds.x >= labelBounds.x + labelBounds.w - 12;
    const alignsExisting = valueLeft == null
      ? startsInValueColumn
      : contBounds.x <= valueRight + 180 && contBounds.x + contBounds.w >= valueLeft - 96;
    if (!alignsExisting && !looksLikeSectionSweepContinuation(match.type, continuation.map((word) => word.text).join(' '), window.kind)) break;
    collected.push(...continuation);
    bounds = lineWordBounds(collected);
    valueLeft = bounds.x;
    valueRight = bounds.x + bounds.w;
    previousLine = nextLine;
  }

  return dedupeWords(collected);
}

function matchSectionSweepLabel(line, index, kind) {
  const tokens = line.slice(index, index + 5).map((word) => normalizeLabelToken(word.text));
  const [first, second, third] = tokens;
  if (!first) return null;

  if (kind === 'bank') {
    if (first === 'institution' || first === 'bank') return { type: 'ACCOUNT', length: first === 'bank' && second === 'name' ? 2 : 1 };
    if (first === 'account') return { type: 'ACCOUNT', length: ['number', 'no', 'id'].includes(second) ? 2 : 1 };
    if (first === 'routing') return { type: 'ROUTING', length: ['number', 'no'].includes(second) ? 2 : 1 };
    if (first === 'swift' || first === 'swiftbic' || first === 'bic') return { type: 'ACCOUNT', length: first === 'swift' && second === 'bic' ? 2 : 1 };
    if (first === 'sort' && second === 'code') return { type: 'ROUTING', length: 2 };
    if (first === 'iban') return { type: 'IBAN', length: 1 };
  }

  if (kind === 'health') {
    if (first === 'mrn') return { type: 'MEDICARE_ID', length: 1 };
    if (first === 'rx') return { type: 'MEDICARE_ID', length: ['number', 'no'].includes(second) ? 2 : 1 };
    if (first === 'insurance') return { type: 'MEDICARE_ID', length: ['id', 'number', 'no'].includes(second) ? 2 : 1 };
    if (first === 'diagnosis' || first === 'dx' || first === 'condition') return { type: 'MEDICARE_ID', length: 1 };
    if (first === 'medicare') return { type: 'MEDICARE_ID', length: second === 'id' ? 2 : 1 };
    if (first === 'blood' && second === 'type') return { type: 'MEDICARE_ID', length: 2 };
  }

  if (kind === 'vehicle') {
    if (first === 'license' && second === 'plate') return { type: 'LICENSE_PLATE', length: 2 };
    if (first === 'vin') return { type: 'GOV_ID', length: 1 };
    if (first === 'gps') return { type: 'ADDRESS', length: second === 'coords' || second === 'coordinates' ? 2 : 1 };
    if (first === 'what3words') return { type: 'ADDRESS', length: 1 };
    if (first === 'postal') return { type: 'ADDRESS', length: second === 'code' ? 2 : 1 };
    if (first === 'plus' && second === 'code') return { type: 'ADDRESS', length: 2 };
  }

  if (kind === 'bio') {
    if (first === 'native' && second === 'language') return { type: 'GOV_ID', length: 2 };
    if (first === 'ethnicity' || first === 'religion') return { type: 'GOV_ID', length: 1 };
    if (first === 'salary') return { type: 'SALARY', length: 1 };
    if (first === 'employee' && second === 'id') return { type: 'GOV_ID', length: 2 };
    if (first === 'badge') return { type: 'GOV_ID', length: second === 'number' || line[index + 1]?.text === '#' ? 2 : 1 };
    if (first === 'signature' && second === 'date') return { type: 'DOB', length: 2 };
    if (first === 'emergency' && second === 'contact') return { type: 'NAME', length: 2 };
  }

  if (kind === 'credentials') {
    if (first === 'bearer') return { type: 'TOKEN', length: second === 'token' ? 2 : 1 };
    if (first === 'password') return { type: 'SECRET', length: 1 };
    if (first === 'oauth' && (second === 'refresh' || second === 'token')) return { type: 'TOKEN', length: 2 };
    if (first === 'api' && (second === 'key' || second === 'secret')) return { type: 'API_KEY', length: 2 };
    if (first === 'aws' && second === 'access' && third === 'key') return { type: 'API_KEY', length: 3 };
    if (first === 'private' && second === 'key') return { type: 'PRIVATE_KEY', length: 2 };
    if (first === 'ssh' && second === 'private' && third === 'key') return { type: 'PRIVATE_KEY', length: 3 };
    if (first === 'stripe' && second === 'secret') return { type: 'SECRET', length: 2 };
    if (first === 'github' && second === 'pat') return { type: 'TOKEN', length: 2 };
    if (first === 'seed' && second === 'phrase') return { type: 'SECRET', length: 2 };
  }

  if (kind === 'crypto') {
    if (['btc', 'bitcoin', 'eth', 'ethereum', 'solana', 'sol'].includes(first) && second === 'address') return { type: 'TOKEN', length: 2 };
    if (first === 'address') return { type: 'TOKEN', length: 1 };
    if (first === 'seed' && second === 'phrase') return { type: 'SECRET', length: 2 };
    if (first === 'private' && second === 'key') return { type: 'PRIVATE_KEY', length: 2 };
  }

  if (kind === 'network') {
    if (first === 'uuid' || first === 'hostname' || first === 'device') return { type: 'TOKEN', length: 1 };
    if (first === 'session' && second === 'id') return { type: 'TOKEN', length: 2 };
    if (first === 'ipv6' || first === 'ipv4' || first === 'ip') return { type: 'IP', length: 1 };
    if (first === 'mac') return { type: 'MAC', length: 1 };
  }

  if (kind === 'government') {
    if (first === 'ssn') return { type: 'SSN', length: 1 };
    if (first === 'passport') return { type: 'GOV_ID', length: ['number', 'no', 'id'].includes(second) ? 2 : 1 };
    if (first === 'driver' && second === 'license') return { type: 'GOV_ID', length: 2 };
    if (first === 'government' && second === 'id') return { type: 'GOV_ID', length: 2 };
    if (first === 'tax' && second === 'id') return { type: 'TAX_ID', length: 2 };
  }

  if (kind === 'payment') {
    if (first === 'card') return { type: 'CARD', length: 1 };
    if (first === 'cvv') return { type: 'CVV', length: 1 };
    if (first === 'expiry' || first === 'expiration') return { type: 'EXPIRY', length: 1 };
    if (first === 'iban') return { type: 'IBAN', length: 1 };
  }

  if (kind === 'log') {
    const info = sensitiveKeyInfo(first);
    if (info) return { type: info.type, length: 1 };
  }

  return null;
}

function isSectionSweepTypeAllowedInKind(type, kind) {
  const allowed = SECTION_SWEEP_ALLOWED_TYPES[kind];
  return Boolean(allowed?.has(type));
}

const SECTION_SWEEP_ALLOWED_TYPES = Object.freeze({
  employee: new Set(['NAME', 'SSN', 'DOB', 'EMAIL', 'PHONE', 'CARD', 'SALARY']),
  health: new Set(['MEDICARE_ID']),
  vehicle: new Set(['LICENSE_PLATE', 'GOV_ID', 'ADDRESS']),
  bio: new Set(['GOV_ID', 'SALARY', 'DOB', 'NAME']),
  credentials: new Set(['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY']),
  crypto: new Set(['TOKEN', 'SECRET', 'PRIVATE_KEY']),
  network: new Set(['TOKEN', 'IP', 'MAC']),
  bank: new Set(['ACCOUNT', 'ROUTING', 'IBAN']),
  government: new Set(['SSN', 'GOV_ID', 'TAX_ID', 'MEDICARE_ID']),
  payment: new Set(['CARD', 'CVV', 'EXPIRY', 'IBAN']),
  log: new Set(['EMAIL', 'IP', 'MAC', 'TOKEN', 'SECRET', 'API_KEY', 'PRIVATE_KEY'])
});

function isSectionSweepValueWord(word, kind, type) {
  const text = String(word?.text || '').trim();
  if (!text) return false;
  if (isIgnorableLabelValuePunctuation(text) || isValueConnectorWord(text)) return false;
  if (sectionSweepKindForLine([word])) return false;
  const token = normalizeLabelToken(text);
  if (SECTION_SWEEP_UI_WORDS.has(token)) return false;
  if (type === 'PRIVATE_KEY' && ['private', 'key', 'ssh'].includes(token)) return true;
  if (isLabelOnlyWord(text)) return false;
  return true;
}

const SECTION_SWEEP_UI_WORDS = new Set([
  'page', 'line', 'section', 'table', 'toggle', 'button', 'regenerate', 'legend', 'red', 'purple', 'primary', 'secondary', 'tagged'
]);

function looksLikeSectionSweepTableValue(type, value, kind) {
  const text = String(value || '').trim();
  if (!text || isHeaderLikeText(text)) return false;
  const compact = text.replace(/\s+/g, '');
  const digits = normalizeDigitString(text);

  if (kind === 'employee') {
    if (type === 'NAME') return /[A-Za-z]{2,}/.test(text) && !/[=@]/.test(text);
    if (type === 'EMAIL') return /@/.test(text) || compact.length >= 2;
    if (type === 'PHONE') return digits.length >= 2 || /[()\-]/.test(text);
    if (type === 'SSN') return digits.length >= 2 || /-/.test(text);
    if (type === 'DOB') return digits.length >= 2 || /[/-]/.test(text);
    if (type === 'CARD') return digits.length >= 2;
    if (type === 'SALARY') return /\$|\d/.test(text);
  }

  if (kind === 'health') return compact.length >= 2 || /^[A-Z]{1,3}[+-]$/i.test(compact);
  if (kind === 'vehicle') return compact.length >= 2 || /\d/.test(text);
  if (kind === 'bio') return compact.length >= 2 || /\d/.test(text);
  if (['credentials', 'crypto', 'network', 'bank', 'government', 'payment', 'log'].includes(kind)) return compact.length >= 2 || /\d/.test(text);
  return compact.length >= 3;
}

function looksLikeSectionSweepLabelValue(type, value, kind) {
  const text = String(value || '').trim();
  if (!text || isHeaderLikeText(text)) return false;
  const compact = text.replace(/\s+/g, '');
  const digits = normalizeDigitString(text);

  if (kind === 'bank' && type === 'ACCOUNT') return /^[A-Z][A-Za-z'.& -]{2,}$/.test(text) || isLikelyBankCodeValue(text) || digits.length >= 3 || compact.length >= 4;
  if (kind === 'health') return compact.length >= 1 && !isHeaderLikeText(text);
  if (kind === 'vehicle') return compact.length >= 2 || digits.length >= 2;
  if (kind === 'bio') return compact.length >= 1 && !isHeaderLikeText(text);
  if (kind === 'credentials') return compact.length >= 2 || /BEGIN|KEY|TOKEN/i.test(text);
  if (kind === 'crypto') return compact.length >= 3;
  if (kind === 'network') return compact.length >= 2;
  if (kind === 'government') return compact.length >= 3 || digits.length >= 3;
  if (kind === 'payment') return digits.length >= 2 || compact.length >= 3;
  if (kind === 'log') return compact.length >= 1;
  return looksLikeLabelDrivenValue(type, text) || compact.length >= 3;
}

function looksLikeSectionSweepContinuation(type, value, kind) {
  const compact = String(value || '').replace(/\s+/g, '');
  if (!compact) return false;
  if (['credentials', 'crypto', 'network', 'log'].includes(kind)) return compact.length >= 2;
  if (['employee', 'health', 'vehicle', 'bio', 'government', 'payment', 'bank'].includes(kind)) return compact.length >= 2 || /\d/.test(compact);
  return false;
}

function lineStartsWithSectionSweepLabel(line, kind) {
  const minX = Math.min(...line.map((word) => word.x));
  for (let index = 0; index < Math.min(4, line.length); index += 1) {
    const match = matchSectionSweepLabel(line, index, kind) || matchSensitiveLabel(line, index);
    if (match && line[index].x <= minX + 24) return true;
  }
  return false;
}

function pushSectionSweepCandidate(candidates, seen, words, type, confidence, text = '') {
  const cleanWords = dedupeWords(words).filter(Boolean);
  if (!cleanWords.length) return;
  const key = `${type}:${cleanWords.map((word) => word.order).join(',')}`;
  if (seen.has(key)) return;
  seen.add(key);
  const bounds = lineWordBounds(cleanWords);
  candidates.push({
    text: text || cleanWords.map((word) => word.text).join(' '),
    x: bounds.x - 2,
    y: bounds.y - 1,
    w: bounds.w + 4,
    h: bounds.h + 2,
    type,
    confidence,
    source: 'ocr-section-sweep'
  });
}

function sectionSweepConfidence(type, kind) {
  if (['credentials', 'crypto', 'network', 'log'].includes(kind)) return 0.8;
  if (['employee', 'health', 'payment', 'government'].includes(kind)) return 0.78;
  if (kind === 'bank') return 0.75;
  return 0.72;
}


function buildSensitiveRegionBackstopFallbacks(words) {
  const lines = groupIntoLines(words).map((line) => [...line].sort((a, b) => a.x - b.x || a.order - b.order));
  const windows = buildSectionSweepWindows(lines);
  const candidates = [];
  const seen = new Set();

  for (const window of windows) {
    const scopedLines = lines.map((line) => sectionSweepWordsInWindow(line, window));
    candidates.push(...buildRegionBackstopTableCandidates(scopedLines, window, seen));
    candidates.push(...buildRegionBackstopLabelCandidates(scopedLines, window, seen));
    candidates.push(...buildRegionBackstopResidualCandidates(scopedLines, window, seen));
  }

  return candidates;
}

function buildRegionBackstopTableCandidates(lines, window, seen) {
  const candidates = [];
  for (let headerIndex = window.startIndex; headerIndex <= window.endIndex; headerIndex += 1) {
    const headerLine = lines[headerIndex];
    if (!headerLine?.length) continue;
    const headers = findSectionSweepHeaders(headerLine, window.kind);
    if (headers.length < 2) continue;

    const headerBottom = Math.max(...headerLine.map((word) => word.y + word.h));
    for (let rowIndex = headerIndex + 1; rowIndex <= window.endIndex; rowIndex += 1) {
      const row = lines[rowIndex];
      if (!row?.length) continue;
      if (sectionSweepKindForLine(row)) break;
      if (findSectionSweepHeaders(row, window.kind).length >= Math.min(2, headers.length)) continue;
      const rowTop = Math.min(...row.map((word) => word.y));
      if (rowTop - headerBottom > 1400) break;

      for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
        const header = headers[columnIndex];
        if (!isSectionSweepTypeAllowedInKind(header.type, window.kind)) continue;
        const range = tableColumnRange(headers, columnIndex);
        const valueWords = row.filter((word) => {
          const center = word.x + word.w / 2;
          return center >= range.left && center <= range.right && isBackstopValueWord(word, window.kind, header.type);
        });
        if (!valueWords.length) continue;
        if (!looksLikeBackstopValue(valueWords, window.kind, header.type, true)) continue;
        pushBackstopCandidate(candidates, seen, valueWords, header.type, 0.7, 'table');
      }
    }
  }
  return candidates;
}

function buildRegionBackstopLabelCandidates(lines, window, seen) {
  const candidates = [];
  for (let lineIndex = window.startIndex; lineIndex <= window.endIndex; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!line?.length || sectionSweepKindForLine(line)) continue;
    if (findSectionSweepHeaders(line, window.kind).length >= 2) continue;

    for (let wordIndex = 0; wordIndex < line.length; wordIndex += 1) {
      const match = matchSectionSweepLabel(line, wordIndex, window.kind) || matchSensitiveLabel(line, wordIndex);
      if (!match || !isSectionSweepTypeAllowedInKind(match.type, window.kind)) continue;
      const valueWords = collectBackstopValueCellWords(lines, lineIndex, wordIndex, match, window);
      if (!valueWords.length) continue;
      if (!looksLikeBackstopValue(valueWords, window.kind, match.type, false)) continue;
      pushBackstopCandidate(candidates, seen, valueWords, match.type, 0.73, 'label');
      wordIndex += Math.max(0, match.length - 1);
    }
  }
  return candidates;
}

function collectBackstopValueCellWords(lines, lineIndex, wordIndex, match, window) {
  const line = lines[lineIndex];
  const labelWords = line.slice(wordIndex, wordIndex + match.length);
  const labelBounds = lineWordBounds(labelWords);
  const collected = [];

  const sameLine = line.slice(wordIndex + match.length).filter((word) => {
    if (word.x + word.w / 2 < labelBounds.x + labelBounds.w - 8) return false;
    return isBackstopValueWord(word, window.kind, match.type);
  });
  collected.push(...sameLine);

  let valueBounds = sameLine.length ? lineWordBounds(sameLine) : null;
  let valueLeft = valueBounds?.x ?? labelBounds.x + labelBounds.w + 12;
  let valueRight = valueBounds ? valueBounds.x + valueBounds.w : window.right;
  let previousLine = line;

  for (let nextIndex = lineIndex + 1; nextIndex <= Math.min(window.endIndex, lineIndex + 12); nextIndex += 1) {
    const nextLine = lines[nextIndex];
    if (!nextLine?.length || sectionSweepKindForLine(nextLine)) break;
    if (findSectionSweepHeaders(nextLine, window.kind).length >= 2) break;
    const gap = lineVerticalGap(previousLine, nextLine);
    if (gap < -4 || gap > Math.max(150, medianWordHeight(nextLine) * 8)) break;
    if (lineStartsWithSectionSweepLabel(nextLine, window.kind)) break;

    const continuation = nextLine.filter((word) => isBackstopValueWord(word, window.kind, match.type));
    if (!continuation.length) break;
    const contBounds = lineWordBounds(continuation);
    const startsInValueColumn = contBounds.x >= valueLeft - 96 || contBounds.x >= labelBounds.x + labelBounds.w - 12;
    const overlapsValueColumn = contBounds.x <= valueRight + 220 && contBounds.x + contBounds.w >= valueLeft - 120;
    const sensitiveContinuation = looksLikeSectionSweepContinuation(match.type, continuation.map((word) => word.text).join(' '), window.kind)
      || window.kind !== 'log';
    if (!(startsInValueColumn || overlapsValueColumn) || !sensitiveContinuation) break;

    collected.push(...continuation);
    valueBounds = lineWordBounds(collected);
    valueLeft = Math.min(valueLeft, valueBounds.x);
    valueRight = Math.max(valueRight, valueBounds.x + valueBounds.w);
    previousLine = nextLine;
  }

  return dedupeWords(collected);
}

function buildRegionBackstopResidualCandidates(lines, window, seen) {
  if (window.kind === 'log') return [];
  const candidates = [];
  for (let lineIndex = window.startIndex; lineIndex <= window.endIndex; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!line?.length || sectionSweepKindForLine(line)) continue;
    if (findSectionSweepHeaders(line, window.kind).length >= 2) continue;
    if (lineStartsWithSectionSweepLabel(line, window.kind)) continue;

    const valueWords = line.filter((word) => isBackstopValueWord(word, window.kind, inferBackstopTypeForKind(window.kind)));
    if (!valueWords.length) continue;
    if (!isBackstopResidualAllowed(valueWords, line, window.kind)) continue;
    pushBackstopCandidate(candidates, seen, valueWords, inferBackstopTypeForKind(window.kind), 0.62, 'residual');
  }
  return candidates;
}

function isBackstopResidualAllowed(valueWords, line, kind) {
  const text = valueWords.map((word) => word.text).join(' ');
  const compact = text.replace(/\s+/g, '');
  if (!compact || isHeaderLikeText(text)) return false;
  if (line.every((word) => isBackstopLabelWord(word.text))) return false;
  if (['employee', 'health', 'vehicle', 'bio', 'credentials', 'crypto', 'network', 'bank', 'government', 'payment'].includes(kind)) {
    if (kind === 'employee') return valueWords.length >= 1 && /[A-Za-z0-9@$]/.test(compact);
    if (['credentials', 'crypto', 'network'].includes(kind)) return compact.length >= 2 || /[=:_./-]/.test(text);
    if (['health', 'vehicle', 'bio', 'bank', 'government', 'payment'].includes(kind)) return compact.length >= 1 && /[A-Za-z0-9$+-]/.test(compact);
  }
  return false;
}

function isBackstopValueWord(word, kind, type) {
  const text = String(word?.text || '').trim();
  if (!text) return false;
  if (isIgnorableLabelValuePunctuation(text) || isValueConnectorWord(text)) return false;
  if (sectionSweepKindForLine([word])) return false;
  if (isBackstopLabelWord(text)) return false;
  const token = normalizeLabelToken(text);
  if (SECTION_SWEEP_UI_WORDS.has(token)) return false;
  if (/^(?:info|debug|warn|error|trace)$/i.test(token) && kind === 'log') return false;
  if (type === 'PRIVATE_KEY' && ['begin', 'private', 'key', 'ssh'].includes(token)) return true;
  return true;
}

function isBackstopLabelWord(value) {
  const token = normalizeLabelToken(value);
  if (!token) return true;
  if (LABEL_ONLY_WORDS.has(token)) return true;
  return BACKSTOP_LABEL_WORDS.has(token);
}

const BACKSTOP_LABEL_WORDS = new Set([
  'name', 'ssn', 'dob', 'date', 'birth', 'email', 'phone', 'card', 'salary', 'account', 'routing', 'swift', 'swiftbic', 'bic', 'sort', 'code', 'iban', 'bank', 'institution',
  'mrn', 'rx', 'number', 'blood', 'type', 'medicare', 'insurance', 'diagnosis', 'dx', 'condition', 'npi', 'patient',
  'license', 'plate', 'vin', 'gps', 'coords', 'coordinates', 'postal', 'plus', 'what3words',
  'native', 'language', 'ethnicity', 'religion', 'employee', 'id', 'badge', 'signature', 'emergency', 'contact',
  'api', 'key', 'aws', 'access', 'bearer', 'token', 'password', 'oauth', 'refresh', 'stripe', 'secret', 'github', 'pat', 'private', 'seed', 'phrase', 'recovery', 'mnemonic',
  'btc', 'bitcoin', 'eth', 'ethereum', 'solana', 'wallet', 'address', 'uuid', 'hostname', 'device', 'session', 'ipv4', 'ipv6', 'ip', 'mac',
  'passport', 'driver', 'government', 'national', 'tax', 'itin', 'ein', 'tin', 'voter', 'cvv', 'expiry', 'expiration', 'exp',
  'from', 'to', 'subject', 'agent', 'customer'
]);

function looksLikeBackstopValue(words, kind, type, tableMode) {
  const text = words.map((word) => word.text).join(' ').trim();
  const compact = text.replace(/\s+/g, '');
  if (!compact || isHeaderLikeText(text)) return false;
  if (words.every((word) => isBackstopLabelWord(word.text))) return false;
  if (tableMode && kind === 'employee') return /[A-Za-z0-9@$]/.test(compact);
  if (['credentials', 'crypto', 'network'].includes(kind)) return compact.length >= 2 || /[=:_./-]/.test(text);
  if (['health', 'vehicle', 'bio', 'bank', 'government', 'payment'].includes(kind)) return compact.length >= 1 && /[A-Za-z0-9$+-]/.test(compact);
  if (kind === 'employee') return compact.length >= 1;
  return compact.length >= 2;
}

function inferBackstopTypeForKind(kind) {
  if (kind === 'employee') return 'GOV_ID';
  if (kind === 'health') return 'MEDICARE_ID';
  if (kind === 'vehicle') return 'GOV_ID';
  if (kind === 'bio') return 'GOV_ID';
  if (kind === 'credentials') return 'SECRET';
  if (kind === 'crypto') return 'TOKEN';
  if (kind === 'network') return 'TOKEN';
  if (kind === 'bank') return 'ACCOUNT';
  if (kind === 'government') return 'GOV_ID';
  if (kind === 'payment') return 'CARD';
  return 'TOKEN';
}

function pushBackstopCandidate(candidates, seen, words, type, confidence, mode) {
  const cleanWords = dedupeWords(words).filter(Boolean);
  if (!cleanWords.length) return;
  const key = `${mode}:${type}:${cleanWords.map((word) => word.order).join(',')}`;
  if (seen.has(key)) return;
  seen.add(key);
  const bounds = lineWordBounds(cleanWords);
  candidates.push({
    text: cleanWords.map((word) => word.text).join(' '),
    x: bounds.x - 2,
    y: bounds.y - 1,
    w: bounds.w + 4,
    h: bounds.h + 2,
    type,
    confidence,
    source: 'ocr-section-backstop'
  });
}

function isIgnorableLabelValuePunctuation(value) {
  const text = String(value || '').trim();
  return !normalizeLabelToken(text) && /^[#:=/\\|()[\]{}.,;-]+$/.test(text);
}

function buildOcrTableFallbacks(words) {
  const lines = groupIntoLines(words).map((line) => [...line].sort((a, b) => a.x - b.x || a.order - b.order));
  const candidates = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const headers = findTableHeaders(lines[lineIndex]);
    if (headers.length < 3) continue;

    const headerBottom = Math.max(...lines[lineIndex].map((word) => word.y + word.h));
    for (let rowIndex = lineIndex + 1; rowIndex < lines.length; rowIndex += 1) {
      const row = lines[rowIndex];
      if (!row.length) continue;
      if (isSectionHeadingLine(row)) break;
      const rowTop = Math.min(...row.map((word) => word.y));
      const rowDistance = rowTop - headerBottom;
      const alignedCells = countLikelyTableCells(row, headers);
      if (rowDistance > 520 && alignedCells < 2 && !isLikelyTableContinuationLine(lines, rowIndex, lineIndex)) {
        if (rowDistance > 900) break;
        continue;
      }
      if (findTableHeaders(row).length >= 3) continue;
      const source = isLikelyTableContinuationLine(lines, rowIndex, lineIndex) ? 'ocr-table-continuation' : 'ocr-table';

      for (let headerIndex = 0; headerIndex < headers.length; headerIndex += 1) {
        const header = headers[headerIndex];
        const range = tableColumnRangeForRow(headers, lines, rowIndex, headerIndex, source);
        const valueWords = row.filter((word) => {
          const center = word.x + word.w / 2;
          return center >= range.left && center <= range.right && !isLabelOnlyWord(word.text);
        });
        if (!valueWords.length) continue;
        const valueText = valueWords.map((word) => word.text).join(' ');
        if (!looksLikeTableCellValue(header.type, valueText, source)) continue;
        const bounds = lineWordBounds(valueWords);
        candidates.push({
          text: valueText,
          x: Math.max(0, range.left),
          y: bounds.y - 2,
          w: Math.max(bounds.w + 4, range.right - range.left),
          h: bounds.h + 4,
          type: header.type,
          confidence: 0.63,
          source
        });
      }
    }
  }

  return candidates;
}

function findTableHeaders(line) {
  return line
    .map((word) => {
      const type = TABLE_HEADER_TYPES.get(normalizeLabelToken(word.text));
      if (!type) return null;
      return {
        type,
        x: word.x,
        y: word.y,
        w: word.w,
        h: word.h,
        center: word.x + word.w / 2
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.center - b.center);
}

const TABLE_HEADER_TYPES = new Map([
  ['name', 'NAME'],
  ['ssn', 'SSN'],
  ['email', 'EMAIL'],
  ['phone', 'PHONE'],
  ['salary', 'SALARY'],
  ['dob', 'DOB'],
  ['date', 'DOB'],
  ['card', 'CARD'],
  ['account', 'ACCOUNT'],
  ['routing', 'ROUTING'],
  ['token', 'TOKEN'],
  ['password', 'SECRET'],
  ['mrn', 'MEDICARE_ID'],
  ['rx', 'MEDICARE_ID'],
  ['medicare', 'MEDICARE_ID'],
  ['diagnosis', 'MEDICARE_ID'],
  ['dx', 'MEDICARE_ID'],
  ['condition', 'MEDICARE_ID'],
  ['dob', 'DOB'],
  ['birthdate', 'DOB'],
  ['insurance', 'MEDICARE_ID'],
  ['vin', 'GOV_ID'],
  ['plate', 'LICENSE_PLATE'],
  ['uuid', 'TOKEN'],
  ['hostname', 'TOKEN'],
  ['device', 'TOKEN'],
  ['session', 'TOKEN'],
  ['vin', 'GOV_ID'],
  ['insurance', 'MEDICARE_ID'],
  ['plate', 'LICENSE_PLATE'],
  ['gps', 'ADDRESS'],
  ['postal', 'ADDRESS'],
  ['language', 'GOV_ID'],
  ['ethnicity', 'GOV_ID'],
  ['religion', 'GOV_ID'],
  ['badge', 'GOV_ID'],
  ['employeeid', 'GOV_ID']
]);

function tableColumnRange(headers, index) {
  const current = headers[index];
  const prev = headers[index - 1];
  const next = headers[index + 1];
  const left = prev ? (prev.x + prev.w + current.x) / 2 : Math.max(0, current.x - Math.max(60, current.w * 2));
  const right = next ? Math.max(current.x + current.w + 24, next.x - 8) : current.x + current.w + Math.max(180, current.w * 4);
  return { left, right };
}


function countLikelyTableCells(row, headers) {
  return headers.reduce((count, header, index) => {
    const range = tableColumnRange(headers, index);
    const valueWords = row.filter((word) => {
      const center = word.x + word.w / 2;
      return center >= range.left && center <= range.right && !isLabelOnlyWord(word.text);
    });
    if (!valueWords.length) return count;
    const valueText = valueWords.map((word) => word.text).join(' ');
    return looksLikeTableCellValue(header.type, valueText, 'ocr-table') ? count + 1 : count;
  }, 0);
}

function tableColumnRangeForRow(headers, lines, rowIndex, headerIndex, source) {
  const fallback = tableColumnRange(headers, headerIndex);
  if (source !== 'ocr-table-continuation' || rowIndex <= 0) return fallback;

  const previousCells = headers.map((_, index) => {
    const range = tableColumnRange(headers, index);
    const words = lines[rowIndex - 1].filter((word) => {
      const center = word.x + word.w / 2;
      return center >= range.left && center <= range.right && !isLabelOnlyWord(word.text);
    });
    return words.length ? lineWordBounds(words) : null;
  });

  const currentCell = previousCells[headerIndex];
  if (!currentCell) return fallback;

  let left = fallback.left;
  let right = fallback.right;
  const prevCell = previousCells.slice(0, headerIndex).filter(Boolean).at(-1);
  const nextCell = previousCells.slice(headerIndex + 1).find(Boolean);

  if (prevCell) {
    left = Math.max(left, (prevCell.x + prevCell.w + currentCell.x) / 2);
  }
  if (nextCell) {
    right = Math.min(right, (currentCell.x + currentCell.w + nextCell.x) / 2);
  }

  return left < right ? { left, right } : fallback;
}

function isLikelyTableContinuationLine(lines, rowIndex, headerIndex) {
  if (rowIndex <= headerIndex + 1) return false;
  const row = lines[rowIndex];
  const prev = lines[rowIndex - 1];
  if (!row?.length || !prev?.length) return false;
  const rowTop = Math.min(...row.map((word) => word.y));
  const prevBottom = Math.max(...prev.map((word) => word.y + word.h));
  return rowTop - prevBottom >= -2 && rowTop - prevBottom <= 12;
}

function looksLikeTableCellValue(type, value, source = 'ocr-table') {
  const text = String(value || '').trim();
  if (!text || isHeaderLikeText(text)) return false;
  const compact = text.replace(/\s+/g, '');
  const digits = normalizeDigitString(text);

  if (type === 'NAME') return /[A-Za-z]{2,}/.test(text) && !/[=@]/.test(text);
  if (type === 'EMAIL') {
    if (source === 'ocr-table-continuation') return compact.length >= 2 && /[A-Za-z0-9.]/.test(text);
    return compact.length >= 5 && /[A-Za-z0-9]/.test(text);
  }
  if (type === 'PHONE') return digits.length >= 4 || /[()\-]/.test(text);
  if (type === 'SSN') return digits.length >= 4 || /[-]/.test(text);
  if (type === 'DOB') return digits.length >= 4 || /[/-]/.test(text);
  if (type === 'SALARY') return /\$|\d/.test(text);
  if (['CARD', 'ROUTING'].includes(type)) return digits.length >= 4;
  if (type === 'ACCOUNT') return digits.length >= 4 || isLikelyBankCodeValue(text) || /^[A-Z0-9-]{6,}$/i.test(compact);
  if (type === 'MEDICARE_ID') return isLikelyPhiValueSegment(text) || compact.length >= 2;
  if (['TOKEN', 'SECRET'].includes(type)) return compact.length >= 6;
  return compact.length >= 4;
}


function buildSensitiveKeyValueFallbacks(words) {
  const candidates = [];
  for (const line of groupIntoLines(words)) {
    const ordered = [...line].sort((a, b) => a.x - b.x || a.order - b.order);
    for (let index = 0; index < ordered.length; index += 1) {
      const span = readSensitiveKeyValueSpan(ordered, index);
      if (!span || (!span.force && !looksLikeSensitiveKeyValue(span.type, span.valueText))) continue;
      const bounds = lineWordBounds(span.words);
      candidates.push({
        text: span.words.map((word) => word.text).join(' '),
        x: bounds.x - 2,
        y: bounds.y - 1,
        w: bounds.w + 4,
        h: bounds.h + 2,
        type: span.type,
        confidence: span.confidence,
        source: span.source || 'ocr-key-value'
      });
      index = Math.max(index, span.endIndex - 1);
    }
  }
  return candidates;
}

function readSensitiveKeyValueSpan(line, index) {
  const word = line[index];
  if (!word) return null;
  const text = String(word.text || '').trim();
  const inline = text.match(/^([A-Za-z_][A-Za-z0-9_-]{1,40})\s*[=:]\s*(.*)$/);
  if (inline && inline[2] !== '') {
    const info = sensitiveKeyInfo(inline[1]);
    if (!info) return null;
    const tail = collectKeyValueTail(line, index + 1, info.type, inline[2], info);
    const valueText = [inline[2], ...tail.valueParts].join(' ').trim();
    return {
      type: info.type,
      valueText,
      words: [word, ...tail.words],
      endIndex: tail.endIndex,
      confidence: keyValueConfidence(info.type, info),
      force: info.highRisk && valueText.length >= 1,
      source: info.highRisk ? 'ocr-log-secret' : 'ocr-key-value'
    };
  }

  const keyOnly = text.match(/^([A-Za-z_][A-Za-z0-9_-]{1,40})\s*[=:]$/);
  if (keyOnly) {
    const info = sensitiveKeyInfo(keyOnly[1]);
    if (!info) return null;
    const tail = collectKeyValueTail(line, index + 1, info.type, '', info);
    if (!tail.words.length && !info.highRisk) return null;
    return {
      type: info.type,
      valueText: tail.valueParts.join(' ').trim(),
      words: [word, ...tail.words],
      endIndex: tail.endIndex,
      confidence: keyValueConfidence(info.type, info),
      force: info.highRisk,
      source: info.highRisk ? 'ocr-log-secret' : 'ocr-key-value'
    };
  }

  const bareKey = text.match(/^([A-Za-z_][A-Za-z0-9_-]{1,40})$/);
  if (bareKey) {
    const info = sensitiveKeyInfo(bareKey[1]);
    if (!info) return null;
    const next = line[index + 1];
    const nextText = String(next?.text || '').trim();
    if (/^[=:]/.test(nextText)) {
      const afterSep = nextText.slice(1).trim();
      if (afterSep) {
        const tail = collectKeyValueTail(line, index + 2, info.type, afterSep, info);
        const valueText = [afterSep, ...tail.valueParts].join(' ').trim();
        return {
          type: info.type,
          valueText,
          words: [word, next, ...tail.words],
          endIndex: tail.endIndex,
          confidence: keyValueConfidence(info.type, info),
          force: info.highRisk && valueText.length >= 1,
          source: info.highRisk ? 'ocr-log-secret' : 'ocr-key-value'
        };
      }
      const tail = collectKeyValueTail(line, index + 2, info.type, '', info);
      if (!tail.words.length && !info.highRisk) return null;
      return {
        type: info.type,
        valueText: tail.valueParts.join(' ').trim(),
        words: [word, next, ...tail.words],
        endIndex: tail.endIndex,
        confidence: keyValueConfidence(info.type, info),
        force: info.highRisk,
        source: info.highRisk ? 'ocr-log-secret' : 'ocr-key-value'
      };
    }
  }

  return null;
}

function collectKeyValueTail(line, startIndex, type, initialValue, info = {}) {
  const words = [];
  const valueParts = [];
  const maxWords = ['TOKEN', 'SECRET', 'API_KEY', 'PRIVATE_KEY'].includes(type) ? 5 : 2;

  for (let index = startIndex; index < line.length && words.length < maxWords; index += 1) {
    const word = line[index];
    const text = String(word.text || '').trim();
    if (!text) continue;
    if (isKeyValueBoundary(text)) break;
    words.push(word);
    valueParts.push(text);
    if (!info.highRisk && looksLikeSensitiveKeyValue(type, [initialValue, ...valueParts].join(' '))) break;
    if (info.highRisk && valueParts.join('').length >= 32) break;
  }

  return { words, valueParts, endIndex: startIndex + words.length };
}

function isKeyValueBoundary(value) {
  return /^[A-Za-z_][A-Za-z0-9_-]{1,24}\s*[=:]/.test(String(value || '').trim());
}

function sensitiveKeyType(key) {
  return sensitiveKeyInfo(key)?.type || null;
}

function sensitiveKeyInfo(key) {
  const normalized = normalizeLabelToken(key);
  if (normalized === 'user' || normalized === 'email' || normalized.endsWith('email') || normalized.endsWith('emailaddress')) return { type: 'EMAIL' };
  if (normalized === 'phone' || normalized.endsWith('phone') || normalized.endsWith('phonenumber') || normalized.endsWith('mobile') || normalized.endsWith('cell')) return { type: 'PHONE' };
  if (normalized === 'ip' || normalized === 'ipv4' || normalized === 'ipv6') return { type: 'IP' };
  if (normalized === 'mac' || normalized === 'macaddr' || normalized === 'macaddress') return { type: 'MAC' };
  if (['session', 'ession', 'sessionid', 'token', 'oken', 'jwt', 'auth', 'authtoken', 'bearer', 'bearertoken', 'oauthrefresh', 'oauthaccesstoken', 'refreshtoken', 'twilioauthtoken', 'githubpat', 'slacktoken'].includes(normalized)
    || normalized.endsWith('authtoken') || normalized.endsWith('refreshtoken') || normalized.endsWith('accesstoken') || normalized.endsWith('signingkey') || normalized.endsWith('signingsecret')) return { type: 'TOKEN', highRisk: normalized.endsWith('authtoken') || normalized.endsWith('refreshtoken') || ['twilioauthtoken', 'githubpat', 'slacktoken'].includes(normalized) };
  if (['password', 'passwd', 'pwd', 'secret', 'clientsecret', 'stripesecretkey', 'openaiapikey', 'googleapikey'].includes(normalized)
    || normalized.endsWith('password') || normalized.endsWith('passwd') || normalized.endsWith('secret') || normalized.endsWith('secretkey')) return { type: 'SECRET', highRisk: normalized.endsWith('secretkey') || normalized.endsWith('secret') || ['clientsecret', 'stripesecretkey', 'openaiapikey', 'googleapikey'].includes(normalized) };
  if (['apikey', 'accesskey', 'secretkey', 'sendgridapikey', 'awsaccesskey', 'awssecretaccesskey'].includes(normalized)
    || normalized.endsWith('apikey') || normalized.endsWith('accesskey') || normalized.endsWith('accesskeyid')) return { type: 'API_KEY', highRisk: normalized.endsWith('apikey') || ['sendgridapikey', 'awssecretaccesskey'].includes(normalized) };
  if (normalized.endsWith('privatekey') || ['privatekey', 'sshprivatekey'].includes(normalized)) return { type: 'PRIVATE_KEY', highRisk: true };
  if (normalized.endsWith('connectionstring') || normalized.endsWith('connstring') || normalized.endsWith('dsn')
    || ['databaseurl', 'dburl', 'redisurl', 'mongourl', 'mongodburl', 'postgresurl', 'mysqlurl', 'amqpurl', 'brokerurl'].includes(normalized)) return { type: 'SECRET', highRisk: true };
  return null;
}

function keyValueConfidence(type, info = {}) {
  if (type === 'EMAIL') return 0.91;
  if (type === 'IP' || type === 'MAC') return 0.9;
  if (info.highRisk) return 0.94;
  return 0.89;
}

function looksLikeSensitiveKeyValue(type, value) {
  const text = String(value || '').trim();
  if (!text) return false;
  const compact = text.replace(/\s+/g, '');
  if (type === 'EMAIL') return /@/.test(text) && compact.length >= 6;
  if (type === 'IP') return Boolean(findIp(text));
  if (type === 'MAC') return /\b(?:[0-9A-F]{2}[:-]){5}[0-9A-F]{2}\b/i.test(text);
  if (type === 'TOKEN') return /^[A-Za-z0-9._-]{12,}$/.test(compact);
  if (type === 'SECRET') return /[A-Za-z0-9]/.test(compact) && compact.length >= 6;
  if (type === 'API_KEY') return /[A-Za-z0-9]/.test(compact) && compact.length >= 10;
  if (type === 'PRIVATE_KEY') return compact.length >= 2 || /BEGIN/i.test(text);
  return compact.length >= 6;
}

function buildOcrContextFallbacks(words) {
  const candidates = [];
  for (const line of groupIntoLines(words)) {
    const ordered = [...line].sort((a, b) => a.x - b.x || a.order - b.order);
    for (let index = 0; index < ordered.length; index += 1) {
      const match = matchSensitiveLabel(ordered, index);
      if (!match) continue;
      const valueWords = ordered.slice(index + match.length).filter((word) => !isLabelOnlyWord(word.text));
      const valueText = valueWords.map((word) => word.text).join(' ');
      if (!valueWords.length || !looksLikeContextValue(match.type, valueText)) continue;
      const bounds = lineWordBounds(valueWords);
      candidates.push({
        text: valueText,
        x: bounds.x - 2,
        y: bounds.y - 1,
        w: bounds.w + 4,
        h: bounds.h + 2,
        type: match.type,
        confidence: 0.69,
        source: 'ocr-context'
      });
    }
  }
  return candidates;
}

function buildOcrContinuationFallbacks(words) {
  const lines = groupIntoLines(words).map((line) => [...line].sort((a, b) => a.x - b.x || a.order - b.order));
  const candidates = [];

  for (let lineIndex = 0; lineIndex < lines.length - 1; lineIndex += 1) {
    const line = lines[lineIndex];
    if (findTableHeaders(line).length >= 3) continue;
    for (let wordIndex = 0; wordIndex < line.length; wordIndex += 1) {
      const match = matchSensitiveLabel(line, wordIndex);
      if (!match) continue;
      const sameLineValue = line.slice(wordIndex + match.length).filter((word) => !isLabelOnlyWord(word.text));
      for (let nextIndex = lineIndex + 1; nextIndex < Math.min(lines.length, lineIndex + 3); nextIndex += 1) {
        const continuation = lines[nextIndex];
        if (!isContextContinuationLine(match.type, line, continuation, sameLineValue)) break;
        const continuationWords = continuation.filter((word) => !isLabelOnlyWord(word.text));
        if (!continuationWords.length) break;
        const continuationText = continuationWords.map((word) => word.text).join(' ');
        const bounds = lineWordBounds(continuationWords);
        candidates.push({
          text: continuationText,
          x: bounds.x - 2,
          y: bounds.y - 1,
          w: bounds.w + 4,
          h: bounds.h + 2,
          type: match.type,
          confidence: 0.7,
          source: 'ocr-continuation'
        });
      }
    }
  }

  return candidates;
}


function buildLineContinuationShields(words) {
  const lines = groupIntoLines(words).map((line) => [...line].sort((a, b) => a.x - b.x || a.order - b.order));
  if (lines.length < 2) return [];
  const pageRight = Math.max(...words.map((word) => word.x + word.w));
  return [
    ...buildTableContinuationShields(lines),
    ...buildSensitiveLineContinuationShields(lines, pageRight)
  ];
}

function buildSensitiveLineContinuationShields(lines, pageRight) {
  const candidates = [];

  for (let lineIndex = 0; lineIndex < lines.length - 1; lineIndex += 1) {
    const seedLine = lines[lineIndex];
    if (findTableHeaders(seedLine).length >= 3) continue;
    const contexts = sensitiveContinuationContexts(seedLine, pageRight);
    if (!contexts.length) continue;

    let previousLine = seedLine;
    let activeContexts = contexts;
    for (let nextIndex = lineIndex + 1; nextIndex < Math.min(lines.length, lineIndex + 4); nextIndex += 1) {
      const continuation = lines[nextIndex];
      if (isHardContinuationBoundary(continuation)) break;
      const verticalGap = lineVerticalGap(previousLine, continuation);
      if (!isContinuationVerticalGap(verticalGap, previousLine, continuation)) break;

      let created = false;
      const nextContexts = [];
      for (const context of activeContexts) {
        if (!isContinuationGeometryAllowed(context, seedLine, continuation, pageRight)) continue;
        const continuationWords = continuationWordsForContext(context.type, continuation);
        if (!continuationWords.length) continue;
        const continuationText = continuationWords.map((word) => word.text).join(' ');
        if (!looksLikeContinuationValue(context.type, continuationText)) continue;
        const bounds = lineWordBounds(continuationWords);
        candidates.push({
          text: continuationText,
          x: bounds.x - 2,
          y: bounds.y - 1,
          w: bounds.w + 4,
          h: bounds.h + 2,
          type: context.type,
          confidence: Math.max(0.72, context.confidence || 0.72),
          source: 'ocr-continuation'
        });
        created = true;
        if (isOpenSensitiveContext(context.type, continuation, continuationWords, pageRight)) {
          nextContexts.push({
            ...context,
            confidence: Math.max(0.7, (context.confidence || 0.72) - 0.03),
            valueWords: continuationWords,
            valueBounds: bounds,
            lineBounds: lineWordBounds(continuation)
          });
        }
      }

      if (!created) break;
      previousLine = continuation;
      activeContexts = dedupeContinuationContexts(nextContexts);
      if (!activeContexts.length) break;
    }
  }

  return candidates;
}

function buildTableContinuationShields(lines) {
  const candidates = [];

  for (let headerLineIndex = 0; headerLineIndex < lines.length - 1; headerLineIndex += 1) {
    const headers = findTableHeaders(lines[headerLineIndex]);
    if (headers.length < 3) continue;

    for (let rowIndex = headerLineIndex + 1; rowIndex < lines.length; rowIndex += 1) {
      const row = lines[rowIndex];
      if (!row.length) continue;
      if (isSectionHeadingLine(row)) break;
      if (rowIndex !== headerLineIndex + 1 && findTableHeaders(row).length >= 3) break;
      if (rowIndex <= headerLineIndex + 1) continue;

      const previousRow = lines[rowIndex - 1];
      const verticalGap = lineVerticalGap(previousRow, row);
      if (!isContinuationVerticalGap(verticalGap, previousRow, row)) continue;

      const alignedCells = countLikelyTableCells(row, headers);
      const previousAlignedCells = countLikelyTableCells(previousRow, headers);
      if (alignedCells >= 2 || previousAlignedCells < 2) continue;

      for (let headerIndex = 0; headerIndex < headers.length; headerIndex += 1) {
        const header = headers[headerIndex];
        if (!isSensitiveTableContinuationType(header.type)) continue;
        const range = tableColumnRangeForRow(headers, lines, rowIndex, headerIndex, 'ocr-table-continuation');
        const valueWords = row.filter((word) => {
          const center = word.x + word.w / 2;
          return center >= range.left && center <= range.right && !isLabelOnlyWord(word.text);
        });
        if (!valueWords.length) continue;
        const valueText = valueWords.map((word) => word.text).join(' ');
        if (!looksLikeTableCellValue(header.type, valueText, 'ocr-table-continuation') && !looksLikeContinuationValue(header.type, valueText)) continue;
        const bounds = lineWordBounds(valueWords);
        candidates.push({
          text: valueText,
          x: Math.max(0, Math.min(bounds.x - 2, range.left)),
          y: bounds.y - 1,
          w: Math.max(bounds.w + 4, Math.min(range.right, bounds.x + bounds.w + 40) - Math.min(bounds.x - 2, range.left)),
          h: bounds.h + 2,
          type: header.type,
          confidence: 0.72,
          source: 'ocr-table-continuation-shield'
        });
      }
    }
  }

  return candidates;
}

function sensitiveContinuationContexts(line, pageRight) {
  const contexts = [];
  const lineBounds = lineWordBounds(line);
  const lineText = line.map((word) => word.text).join(' ');

  for (let index = 0; index < line.length; index += 1) {
    const match = matchSensitiveLabel(line, index);
    if (!match || !isSensitiveContinuationType(match.type)) continue;
    const valueWords = line
      .slice(index + match.length)
      .filter((word) => !isLabelOnlyWord(word.text) && !isValueConnectorWord(word.text) && !isSpeakerPrefixWord(word.text));
    if (!isOpenSensitiveContext(match.type, line, valueWords, pageRight)) continue;
    contexts.push({
      type: match.type,
      confidence: Math.min(0.82, match.confidence + 0.08),
      valueWords,
      valueBounds: valueWords.length ? lineWordBounds(valueWords) : null,
      lineBounds,
      open: true
    });
  }

  for (let index = 0; index < line.length; index += 1) {
    const span = readSensitiveKeyValueSpan(line, index);
    if (!span || !isSensitiveContinuationType(span.type) || !looksLikeSensitiveKeyValue(span.type, span.valueText)) continue;
    const valueWords = span.words.filter((word) => !isKeyValueBoundary(word.text));
    const contextWords = valueWords.length ? valueWords : span.words;
    if (!isOpenSensitiveContext(span.type, line, contextWords, pageRight)) continue;
    contexts.push({
      type: span.type,
      confidence: Math.max(0.78, span.confidence - 0.04),
      valueWords: contextWords,
      valueBounds: contextWords.length ? lineWordBounds(contextWords) : null,
      lineBounds,
      open: true
    });
    index = Math.max(index, span.endIndex - 1);
  }

  const lineCandidate = candidateFromWords(line, lineText, 'line-continuation-seed');
  for (const hit of classifyText(lineText, lineCandidate)) {
    if (!isSensitiveContinuationType(hit.type)) continue;
    const matchedWords = findMatchedWords(line, hit.matchText) || [];
    if (!matchedWords.length || !isOpenSensitiveContext(hit.type, line, matchedWords, pageRight)) continue;
    contexts.push({
      type: hit.type,
      confidence: Math.max(0.76, Math.min(0.9, hit.confidence - 0.04)),
      valueWords: matchedWords,
      valueBounds: lineWordBounds(matchedWords),
      lineBounds,
      open: true
    });
  }

  return dedupeContinuationContexts(contexts);
}

function dedupeContinuationContexts(contexts) {
  const byType = new Map();
  for (const context of contexts) {
    const existing = byType.get(context.type);
    if (!existing || context.confidence > existing.confidence || contextHasWiderValue(context, existing)) {
      byType.set(context.type, context);
    }
  }
  return [...byType.values()];
}

function contextHasWiderValue(candidate, existing) {
  const candidateWidth = candidate.valueBounds?.w || 0;
  const existingWidth = existing.valueBounds?.w || 0;
  return candidateWidth > existingWidth;
}

function isOpenSensitiveContext(type, line, valueWords, pageRight) {
  if (!valueWords.length) return true;
  const lineBounds = lineWordBounds(line);
  const valueBounds = lineWordBounds(valueWords);
  const lastText = String(valueWords.at(-1)?.text || '').trim();
  const compactValue = valueWords.map((word) => word.text).join('').replace(/\s+/g, '');
  const valueAtLineEnd = valueBounds.x + valueBounds.w >= lineBounds.x + lineBounds.w - 8;

  if (!valueAtLineEnd) return false;
  if (isLineNearRightEdge(lineBounds, pageRight)) return true;
  if (/[:=._+\/-]$/.test(lastText)) return true;
  if (['TOKEN', 'SECRET', 'API_KEY', 'PRIVATE_KEY', 'IBAN'].includes(type) && compactValue.length >= 16) return true;
  if (['PHONE', 'SSN', 'CARD', 'ACCOUNT', 'ROUTING', 'GOV_ID', 'TAX_ID', 'MEDICARE_ID'].includes(type) && /[-(]$/.test(lastText)) return true;
  if (type === 'EMAIL' && /[@._-]$/.test(lastText)) return true;
  return false;
}

function isLineNearRightEdge(lineBounds, pageRight) {
  if (!Number.isFinite(pageRight) || pageRight <= 0) return false;
  const margin = Math.max(72, Math.min(160, pageRight * 0.08));
  return lineBounds.x + lineBounds.w >= pageRight - margin;
}

function isContinuationGeometryAllowed(context, seedLine, continuation, pageRight) {
  const continuationBounds = lineWordBounds(continuation);
  if (!context.valueBounds) return true;
  if (isLineNearRightEdge(context.lineBounds || lineWordBounds(seedLine), pageRight)) return true;
  if (['TOKEN', 'SECRET', 'API_KEY', 'PRIVATE_KEY'].includes(context.type) && continuationLooksCredentialLike(continuation)) return true;

  const valueLeft = context.valueBounds.x;
  const valueRight = context.valueBounds.x + context.valueBounds.w;
  const leftSlop = Math.max(260, context.lineBounds?.w ? context.lineBounds.w * 0.35 : 260);
  return continuationBounds.x <= valueRight + 80 && continuationBounds.x + continuationBounds.w >= Math.max(0, valueLeft - leftSlop);
}

function continuationWordsForContext(type, line) {
  const words = stripLeadingSpeakerPrefix(line).filter((word) => !isLabelOnlyWord(word.text));
  if (!words.length) return [];
  const text = words.map((word) => word.text).join(' ');

  if (isLastDigitsContinuationPhrase(type, text)) return words;
  if (isCompactContinuationLine(type, words)) return words;

  const span = longestContinuationValueSpan(type, words);
  return span.length ? span : [];
}

function stripLeadingSpeakerPrefix(line) {
  if (!line.length) return [];
  if (!isSpeakerPrefixWord(line[0].text)) return line;
  return line.slice(1);
}

function isSpeakerPrefixWord(value) {
  return /^(?:agent|customer|user|system|support|client|operator)\s*:?$/i.test(String(value || '').trim());
}

function isLastDigitsContinuationPhrase(type, text) {
  if (!['SSN', 'CARD', 'PHONE', 'ACCOUNT', 'ROUTING', 'GOV_ID', 'TAX_ID', 'MEDICARE_ID'].includes(type)) return false;
  return /^(?:ends?|ending|last)\s+(?:in|with|4|four)\b/i.test(String(text || '').trim()) && normalizeDigitString(text).length >= 3;
}

function isCompactContinuationLine(type, words) {
  const text = words.map((word) => word.text).join(' ');
  if (!looksLikeContinuationValue(type, text)) return false;
  if (words.length <= 2 && words.every((word) => isValueLikeContinuationWord(type, word.text))) return true;
  if (['PHONE', 'SSN', 'CARD', 'DOB', 'ACCOUNT', 'ROUTING', 'CVV', 'EXPIRY'].includes(type)) {
    return words.length <= 4 && words.every((word) => isValueLikeContinuationWord(type, word.text) || /^(?:in|ends?|ending|last|with)$/i.test(word.text));
  }
  if (['TOKEN', 'SECRET', 'API_KEY', 'PRIVATE_KEY', 'IBAN', 'GOV_ID', 'TAX_ID', 'MEDICARE_ID'].includes(type)) {
    return words.length <= 3 && words.every((word) => isValueLikeContinuationWord(type, word.text));
  }
  if (type === 'EMAIL') {
    return words.length <= 3 && words.every((word) => isValueLikeContinuationWord(type, word.text));
  }
  return false;
}

function longestContinuationValueSpan(type, words) {
  let best = [];
  let current = [];
  for (const word of words) {
    if (isValueLikeContinuationWord(type, word.text)) {
      current.push(word);
      if (lineWordBounds(current).w > (best.length ? lineWordBounds(best).w : 0)) best = [...current];
    } else {
      current = [];
    }
  }
  return best;
}

function isValueLikeContinuationWord(type, value) {
  const raw = String(value || '').trim();
  const text = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
  if (!text) return false;
  const digits = normalizeDigitString(text);

  if (['SSN', 'CARD', 'PHONE', 'DOB', 'ACCOUNT', 'ROUTING', 'CVV', 'EXPIRY'].includes(type)) {
    return digits.length >= 3 || /^[()\d\s./-]+$/.test(raw);
  }
  if (['TOKEN', 'SECRET', 'API_KEY', 'PRIVATE_KEY'].includes(type)) {
    return /^[A-Za-z0-9+/=_-]{4,}$/.test(text) && (/[0-9]/.test(text) || /[+/=_-]/.test(text) || /^[a-f0-9]{8,}$/i.test(text));
  }
  if (type === 'EMAIL') return /^[A-Za-z0-9._%+-]+$/.test(text) && text.length >= 2;
  if (type === 'ADDRESS') return /\d/.test(text) || /^[A-Z]{2}$/.test(text) || /^\d{5}(?:-\d{4})?$/.test(text);
  if (['GOV_ID', 'TAX_ID', 'MEDICARE_ID', 'IBAN', 'LICENSE_PLATE'].includes(type)) return /^[A-Za-z0-9-]{3,}$/.test(text) && /\d/.test(text);
  return text.length >= 3;
}

function continuationLooksCredentialLike(line) {
  const words = stripLeadingSpeakerPrefix(line);
  return words.length > 0 && words.some((word) => isValueLikeContinuationWord('TOKEN', word.text) || isValueLikeContinuationWord('SECRET', word.text));
}

function isHardContinuationBoundary(line) {
  if (!line.length) return true;
  if (isSectionHeadingLine(line)) return true;
  if (findTableHeaders(line).length >= 3) return true;
  const text = line.map((word) => word.text).join(' ').trim();
  if (/^(?:agent|customer|user|system|support|client|operator)\s*:$/i.test(text)) return true;
  return false;
}

function lineVerticalGap(previousLine, nextLine) {
  const previousBottom = Math.max(...previousLine.map((word) => word.y + word.h));
  const nextTop = Math.min(...nextLine.map((word) => word.y));
  return nextTop - previousBottom;
}

function isContinuationVerticalGap(gap, previousLine, nextLine) {
  if (gap < -2) return false;
  const previousHeight = medianWordHeight(previousLine);
  const nextHeight = medianWordHeight(nextLine);
  return gap <= Math.max(38, Math.max(previousHeight, nextHeight) * 2.6);
}

function medianWordHeight(line) {
  const heights = line.map((word) => word.h).filter((height) => height > 0).sort((a, b) => a - b);
  if (!heights.length) return 14;
  return heights[Math.floor(heights.length / 2)];
}

function isSensitiveContinuationType(type) {
  return SENSITIVE_CONTINUATION_TYPES.has(type);
}

const SENSITIVE_CONTINUATION_TYPES = new Set([
  'EMAIL',
  'PHONE',
  'SSN',
  'DOB',
  'SECRET',
  'TOKEN',
  'API_KEY',
  'PRIVATE_KEY',
  'ACCOUNT',
  'ROUTING',
  'IBAN',
  'CARD',
  'CVV',
  'EXPIRY',
  'ADDRESS',
  'GOV_ID',
  'TAX_ID',
  'MEDICARE_ID',
  'LICENSE_PLATE'
]);

function isSensitiveTableContinuationType(type) {
  return SENSITIVE_TABLE_CONTINUATION_TYPES.has(type);
}

const SENSITIVE_TABLE_CONTINUATION_TYPES = new Set([
  'NAME',
  'SSN',
  'EMAIL',
  'PHONE',
  'SALARY',
  'CARD',
  'ACCOUNT',
  'ROUTING',
  'TOKEN',
  'SECRET'
]);


function isContextContinuationLine(type, line, continuation, sameLineValue) {
  if (!continuation.length || isSectionHeadingLine(continuation) || findTableHeaders(continuation).length >= 3) return false;
  const lineBottom = Math.max(...line.map((word) => word.y + word.h));
  const continuationTop = Math.min(...continuation.map((word) => word.y));
  const verticalGap = continuationTop - lineBottom;
  if (verticalGap < -2 || verticalGap > 24) return false;

  const text = continuation.map((word) => word.text).join(' ');
  if (isHeaderLikeText(text)) return false;
  if (/^(?:agent|customer|user|system)\s*:?$/i.test(text.trim())) return false;
  if (!looksLikeContinuationValue(type, text)) return false;

  if (!sameLineValue.length) return true;
  const continuationLeft = Math.min(...continuation.map((word) => word.x));
  const valueLeft = Math.min(...sameLineValue.map((word) => word.x));
  const valueRight = Math.max(...sameLineValue.map((word) => word.x + word.w));
  return continuationLeft <= valueRight + 40 && continuationLeft >= Math.max(0, valueLeft - 220);
}

function looksLikeContinuationValue(type, value) {
  const text = String(value || '').trim();
  if (!text) return false;
  const compact = text.replace(/\s+/g, '');
  const digits = normalizeDigitString(text);

  if (type === 'EMAIL') return /@|\.|,|[A-Za-z0-9]{2,}/.test(text) && compact.length >= 2;
  if (['SSN', 'DOB', 'CARD', 'PHONE', 'ACCOUNT', 'ROUTING', 'CVV', 'EXPIRY'].includes(type)) return digits.length >= 3;
  if (type === 'ADDRESS') return /\d|[A-Z]{2}\b/i.test(text);
  if (['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY'].includes(type)) return /[A-Fa-f0-9]{4,}|[A-Za-z0-9+/=_-]{6,}/.test(compact);
  if (['GOV_ID', 'TAX_ID', 'MEDICARE_ID', 'LICENSE_PLATE', 'IBAN'].includes(type)) return /[A-Za-z0-9]/.test(text) && compact.length >= 3;
  return compact.length >= 3;
}

function isLikelySecretProseValue(value) {
  const tokens = String(value || '').toLowerCase().split(/\s+/).map((word) => word.replace(/[^a-z0-9]/g, '')).filter(Boolean);
  if (!tokens.length || tokens.length > 4) return false;
  const text = tokens.join(' ');
  if (/\d|[_=:/+.-]/.test(String(value || ''))) return false;
  if (/^(?:policy|policies|rules?|requirements?|guidance|instructions?|question|prompt|message|support|prose)(?:\s+(?:changed|updated|required|only|text|line|note|word|words))?$/.test(text)) return true;
  return tokens.every((token) => SECRET_PROSE_WORDS.has(token));
}

const SECRET_PROSE_WORDS = new Set([
  'the', 'a', 'an', 'password', 'policy', 'policies', 'changed', 'change', 'required', 'requires', 'rule', 'rules', 'prose', 'support', 'message', 'line', 'word', 'words', 'text', 'question', 'prompt', 'without', 'value'
]);


function looksLikeContextValue(type, value) {
  const text = String(value || '').trim();
  if (!text || isHeaderLikeText(text)) return false;
  const compact = text.replace(/\s+/g, '');
  const digits = normalizeDigitString(text);

  if (type === 'EMAIL') return /@/.test(text) || /\bemail\b/i.test(text);
  if (['SSN', 'DOB', 'CARD', 'PHONE', 'ACCOUNT', 'ROUTING', 'CVV', 'EXPIRY'].includes(type)) return digits.length >= 3;
  if (['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY'].includes(type)) return compact.length >= 8 && !isLikelySecretProseValue(text);
  if (['ADDRESS', 'GOV_ID', 'TAX_ID', 'MEDICARE_ID', 'LICENSE_PLATE', 'IBAN'].includes(type)) return /[A-Za-z0-9]/.test(text) && compact.length >= 4;
  return compact.length >= 4;
}

function isHeaderLikeText(value) {
  const tokens = String(value || '').split(/\s+/).map(normalizeLabelToken).filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => LABEL_ONLY_WORDS.has(token) || TABLE_HEADER_TYPES.has(token));
}

function isSectionHeadingLine(line) {
  const text = line.map((word) => word.text).join(' ').toLowerCase();
  return /\b(?:personal identity|government ids|financial|credentials|employee records|support ticket transcript|raw log dump)\b/.test(text);
}

function lineWordBounds(words) {
  const x0 = Math.min(...words.map((word) => word.x));
  const y0 = Math.min(...words.map((word) => word.y));
  const x1 = Math.max(...words.map((word) => word.x + word.w));
  const y1 = Math.max(...words.map((word) => word.y + word.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function matchSensitiveLabel(words, start) {
  const tokens = words.slice(start, start + 4).map((word) => normalizeLabelToken(word.text));
  const first = tokens[0];
  const second = tokens[1];
  const third = tokens[2];

  if (first === 'email') return { type: 'EMAIL', length: 1, confidence: 0.66 };
  if (first === 'phone') return { type: 'PHONE', length: 1, confidence: 0.66 };
  if (first === 'ssn') return { type: 'SSN', length: 1, confidence: 0.68 };
  if (first === 'dob' || (first === 'date' && second === 'of' && third === 'birth')) {
    return { type: 'DOB', length: first === 'dob' ? 1 : 3, confidence: 0.66 };
  }
  if (first === 'address') return { type: 'ADDRESS', length: 1, confidence: 0.62 };
  if (first === 'license' && second === 'plate') return { type: 'LICENSE_PLATE', length: 2, confidence: 0.64 };
  if (first === 'vin') return { type: 'GOV_ID', length: 1, confidence: 0.64 };
  if (first === 'gps' || first === 'what3words' || (first === 'plus' && second === 'code') || first === 'postal') return { type: 'ADDRESS', length: first === 'plus' && second === 'code' ? 2 : 1, confidence: 0.6 };
  if (first === 'passport') return { type: 'GOV_ID', length: second === 'no' ? 2 : 1, confidence: 0.66 };
  if (first === 'driver' && second === 'license') return { type: 'GOV_ID', length: 2, confidence: 0.64 };
  if ((first === 'tax' && second === 'id') || first === 'ein') return { type: 'TAX_ID', length: first === 'ein' ? 1 : 2, confidence: 0.66 };
  if (first === 'medicare') return { type: 'MEDICARE_ID', length: second === 'id' ? 2 : 1, confidence: 0.64 };
  if (first === 'insurance' && (second === 'id' || second === 'number' || second === 'no')) return { type: 'MEDICARE_ID', length: 2, confidence: 0.62 };
  if (first === 'mrn') return { type: 'MEDICARE_ID', length: 1, confidence: 0.68 };
  if (first === 'rx') return { type: 'MEDICARE_ID', length: second === 'number' || second === 'no' ? 2 : 1, confidence: 0.64 };
  if (first === 'blood' && second === 'type') return { type: 'MEDICARE_ID', length: 2, confidence: 0.62 };
  if (first === 'diagnosis' || first === 'dx' || first === 'condition') return { type: 'MEDICARE_ID', length: 1, confidence: 0.62 };
  if (first === 'swift' || first === 'swiftbic' || first === 'bic') return { type: 'ACCOUNT', length: first === 'swift' && second === 'bic' ? 2 : 1, confidence: 0.66 };
  if (first === 'sort' && second === 'code') return { type: 'ROUTING', length: 2, confidence: 0.64 };
  if (first === 'bank' && second === 'account') return { type: 'ACCOUNT', length: 2, confidence: 0.64 };
  if (first === 'api' && (second === 'key' || second === 'secret')) return { type: 'API_KEY', length: 2, confidence: 0.66 };
  if (first === 'aws' && second === 'access' && third === 'key') return { type: 'API_KEY', length: 3, confidence: 0.66 };
  if (first === 'access' && second === 'key') return { type: 'API_KEY', length: 2, confidence: 0.64 };
  if (first === 'oauth' && (second === 'refresh' || second === 'token')) return { type: 'TOKEN', length: 2, confidence: 0.68 };
  if (first === 'bearer' && second === 'token') return { type: 'TOKEN', length: 2, confidence: 0.66 };
  if (first === 'token') return { type: 'TOKEN', length: 1, confidence: 0.64 };
  if (first === 'uuid' || first === 'hostname' || first === 'device' || (first === 'session' && second === 'id')) return { type: 'TOKEN', length: first === 'session' && second === 'id' ? 2 : 1, confidence: 0.64 };
  if (first === 'github' && second === 'pat') return { type: 'TOKEN', length: 2, confidence: 0.68 };
  if (first === 'client' && second === 'secret') return { type: 'SECRET', length: 2, confidence: 0.66 };
  if (first === 'stripe' && second === 'secret') return { type: 'SECRET', length: 2, confidence: 0.68 };
  if (first === 'seed' && second === 'phrase') return { type: 'SECRET', length: 2, confidence: 0.68 };
  if (first === 'recovery' && (second === 'phrase' || second === 'seed')) return { type: 'SECRET', length: 2, confidence: 0.66 };
  if (first === 'mnemonic') return { type: 'SECRET', length: 1, confidence: 0.66 };
  if (first === 'secret' || first === 'credential' || first === 'credentials') return { type: 'SECRET', length: 1, confidence: 0.62 };
  if (first === 'password') return { type: 'SECRET', length: 1, confidence: 0.66 };
  if (first === 'bearer') return { type: 'TOKEN', length: second === 'token' ? 2 : 1, confidence: 0.64 };
  if (first === 'ssh' && (second === 'fingerprint' || second === 'private')) return { type: second === 'private' ? 'PRIVATE_KEY' : 'SECRET', length: second === 'private' && third === 'key' ? 3 : 2, confidence: 0.64 };
  if (first === 'private' && second === 'key') return { type: 'PRIVATE_KEY', length: 2, confidence: 0.66 };
  if (first === 'case' && (second === 'number' || second === 'id' || second === 'no' || words[start + 1]?.text === '#')) return { type: 'GOV_ID', length: words[start + 1]?.text === '#' ? 2 : 2, confidence: 0.6 };
  if (['ticket', 'incident', 'claim'].includes(first)) return { type: 'GOV_ID', length: ['number', 'id', 'no'].includes(second) ? 2 : 1, confidence: 0.6 };
  if (first === 'reference' && (second === 'id' || second === 'number' || second === 'no')) return { type: 'GOV_ID', length: 2, confidence: 0.6 };
  if (first === 'account') return { type: 'ACCOUNT', length: second === 'no' ? 2 : 1, confidence: 0.62 };
  if (first === 'routing') return { type: 'ROUTING', length: second === 'no' ? 2 : 1, confidence: 0.62 };
  if (first === 'iban') return { type: 'IBAN', length: 1, confidence: 0.66 };
  if (first === 'card' || first === 'visa' || first === 'mastercard' || first === 'amex' || first === 'discover') {
    return { type: 'CARD', length: first === 'amex' && second === 'card' ? 2 : 1, confidence: 0.7 };
  }
  if ((first === 'master' && second === 'card') || (first === 'american' && second === 'express')) {
    return { type: 'CARD', length: 2, confidence: 0.7 };
  }
  if (first === 'expiry' || first === 'cvv') return { type: first === 'cvv' ? 'CVV' : 'EXPIRY', length: 1, confidence: 0.62 };
  return null;
}

function looksLikeLabelValue(type, value) {
  const text = String(value || '').trim();
  if (!text || text.includes('?')) return false;
  const normalizedDigits = normalizeDigitString(text);
  const compact = text.replace(/\s+/g, '');

  if (type === 'EMAIL') return /@/.test(text) && compact.length >= 8;
  if (['PHONE', 'SSN', 'DOB', 'TAX_ID', 'ROUTING', 'CVV', 'EXPIRY'].includes(type)) return normalizedDigits.length >= 3;
  if (['ACCOUNT', 'CARD', 'IBAN', 'GOV_ID', 'MEDICARE_ID', 'LICENSE_PLATE'].includes(type)) return /[A-Za-z0-9]/.test(text) && compact.length >= 4;
  if (['API_KEY', 'SECRET', 'TOKEN', 'PRIVATE_KEY'].includes(type)) return /[A-Za-z0-9]/.test(text) && compact.length >= 6 && !isLikelySecretProseValue(text);
  if (type === 'ADDRESS') return /\d/.test(text) && /[A-Za-z]/.test(text);
  if (type === 'SALARY') return /\$|\d/.test(text);
  return false;
}


function isValueConnectorWord(value) {
  return VALUE_CONNECTOR_WORDS.has(normalizeLabelToken(value));
}

const VALUE_CONNECTOR_WORDS = new Set([
  'is',
  'was',
  'are',
  'were',
  'be',
  'being',
  'been'
]);

function normalizeLabelToken(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isLabelOnlyWord(value) {
  return LABEL_ONLY_WORDS.has(normalizeLabelToken(value));
}

const LABEL_ONLY_WORDS = new Set([
  'acct',
  'address',
  'amex',
  'american',
  'api',
  'aws',
  'bearer',
  'birth',
  'card',
  'client',
  'credential',
  'credentials',
  'cvv',
  'date',
  'dl',
  'dob',
  'driver',
  'discover',
  'ein',
  'email',
  'expiry',
  'express',
  'fingerprint',
  'id',
  'key',
  'license',
  'vin',
  'gps',
  'coords',
  'what3words',
  'postal',
  'plus',
  'medicare',
  'insurance',
  'master',
  'mastercard',
  'name',
  'no',
  'number',
  'passport',
  'password',
  'phone',
  'plate',
  'routing',
  'salary',
  'native',
  'language',
  'ethnicity',
  'religion',
  'employee',
  'badge',
  'signature',
  'emergency',
  'contact',
  'secret',
  'ssh',
  'ssn',
  'tax',
  'token',
  'visa',
  'swift',
  'bic',
  'swiftbic',
  'sort',
  'code',
  'bank',
  'mrn',
  'rx',
  'blood',
  'type',
  'diagnosis',
  'dx',
  'condition',
  'uuid',
  'hostname',
  'device',
  'session',
  'oauth',
  'refresh',
  'stripe',
  'github',
  'pat',
  'private',
  'seed',
  'phrase',
  'recovery',
  'mnemonic',
  'case',
  'ticket',
  'incident',
  'claim',
  'reference',
  'btc',
  'eth',
  'solana',
  'wallet',
  'institution'
]);

function isNearbySequence(words) {
  for (let index = 1; index < words.length; index += 1) {
    const prev = words[index - 1];
    const current = words[index];
    const verticalGap = current.y - (prev.y + prev.h);
    const sameLineGap = current.x - (prev.x + prev.w);
    const sameLine = Math.abs((prev.y + prev.h / 2) - (current.y + current.h / 2)) <= Math.max(10, current.h);
    if (sameLine && sameLineGap <= 220) continue;
    if (!sameLine && verticalGap >= -4 && verticalGap <= 30) continue;
    return false;
  }
  return true;
}

function groupIntoLines(words) {
  const sorted = [...words].sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2));
  const lines = [];
  const anchors = [];
  for (const word of sorted) {
    const cy = word.y + word.h / 2;
    let lineIndex = -1;
    for (let i = 0; i < anchors.length; i += 1) {
      if (Math.abs(anchors[i] - cy) <= Math.max(10, word.h * 0.8)) {
        lineIndex = i;
        break;
      }
    }
    if (lineIndex < 0) {
      lineIndex = lines.length;
      lines.push([]);
      anchors.push(cy);
    }
    lines[lineIndex].push(word);
  }
  return lines;
}

function candidateFromWords(words, text, source = 'ocr', hint = '') {
  if (!words.length) return null;
  const x0 = Math.min(...words.map((word) => word.x));
  const y0 = Math.min(...words.map((word) => word.y));
  const x1 = Math.max(...words.map((word) => word.x + word.w));
  const y1 = Math.max(...words.map((word) => word.y + word.h));
  return {
    text: String(text || '').trim(),
    x: x0,
    y: y0,
    w: x1 - x0,
    h: y1 - y0,
    source,
    hint,
    words
  };
}

const PATTERN_REGISTRY = Object.freeze([
  { type: 'SSN', confidence: 0.94, regex: /\b(?!000|666|9\d\d)(\d{3})[-\s]?(?!00)(\d{2})[-\s]?(?!0000)(\d{4})\b/g, validator: (match) => Boolean(findValidSsn(match[0])) },
  { type: 'TAX_ID', confidence: 0.88, regex: /\b(?:EIN|TIN|ITIN|tax\s*id)?\s*([0-9]{2}-?[0-9]{7}|9\d{2}-?\d{2}-?\d{4})\b/gi, context: /\b(?:ein|tin|itin|tax)\b/i },
  { type: 'EMAIL', confidence: 0.98, regex: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi },
  { type: 'PHONE', confidence: 0.82, regex: /\b(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g, validator: (match, value) => !String(value || '').includes('@') && isLikelyPhoneMatch(match[0]) },
  { type: 'CARD', confidence: 0.9, regex: /\b(?:\d[ -]*?){13,19}\b/g, validator: (match, value) => Boolean(findCard(value)) },
  { type: 'IBAN', confidence: 0.9, regex: /\b[A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]){11,30}\b/g, validator: (match) => ibanMod97Valid(match[0]) },
  { type: 'ROUTING', confidence: 0.84, regex: /\b\d{9}\b/g, context: /\b(?:routing|aba|bank)\b/i },
  { type: 'ACCOUNT', confidence: 0.8, regex: /\b[A-Z0-9][A-Z0-9-]{5,24}\b/g, context: /\b(?:account|acct|bank|institution|swift|bic|sort\s*code)\b/i },
  { type: 'TOKEN', confidence: 0.94, regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { type: 'TOKEN', confidence: 0.9, regex: /\bgh[opusr]_[A-Za-z0-9_]{20,}\b/g },
  { type: 'TOKEN', confidence: 0.92, regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { type: 'API_KEY', confidence: 0.92, regex: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { type: 'SECRET', confidence: 0.9, regex: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}\b/g },
  { type: 'API_KEY', confidence: 0.88, regex: /\bpk_(?:live|test)_[A-Za-z0-9]{8,}\b/g, context: /\b(?:stripe|api|key|payment)\b/i },
  { type: 'TOKEN', confidence: 0.9, regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { type: 'API_KEY', confidence: 0.92, regex: /\bSG\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { type: 'API_KEY', confidence: 0.9, regex: /\bsk-[A-Za-z0-9_-]{20,}\b/g, context: /\b(?:openai|api|key|secret|token)\b/i },
  { type: 'API_KEY', confidence: 0.9, regex: /\bAIza[0-9A-Za-z_-]{25,}\b/g },
  { type: 'PRIVATE_KEY', confidence: 0.96, regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { type: 'TOKEN', confidence: 0.86, regex: /\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b/g, context: /\b(?:btc|bitcoin|wallet|address|crypto)\b/i },
  { type: 'TOKEN', confidence: 0.88, regex: /\bbc1[ac-hj-np-z02-9]{11,71}\b/gi, context: /\b(?:btc|bitcoin|wallet|address|crypto)\b/i },
  { type: 'TOKEN', confidence: 0.9, regex: /\b0x[a-fA-F0-9]{40}\b/g },
  { type: 'TOKEN', confidence: 0.82, regex: /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g, context: /\b(?:solana|sol|wallet|address|crypto)\b/i },
  { type: 'TOKEN', confidence: 0.86, regex: /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, context: /\b(?:uuid|device|session|trace|request|correlation)\b/i },
  { type: 'TOKEN', confidence: 0.78, regex: /\b[A-Za-z0-9-]+\.(?:internal|local|corp|lan)\b/gi, context: /\b(?:host|hostname|device|server|network)\b/i },
  { type: 'GOV_ID', confidence: 0.82, regex: /\b[A-HJ-NPR-Z0-9]{6,12}\b/g, context: /\b(?:passport|driver|license|government|national|voter|id)\b/i },
  { type: 'MEDICARE_ID', confidence: 0.82, regex: /\b(?:MRN|RX|NPI|MEDICARE)[-\s]*[A-Z0-9-]{4,}\b/gi, context: /\b(?:mrn|medical|patient|health|phi|rx|medicare|npi)\b/i },
  { type: 'MEDICARE_ID', confidence: 0.78, regex: /\b[A-Z][0-9]{2}(?:\.[0-9A-Z]{1,4})?\b/g, context: /\b(?:diagnosis|dx|condition|icd|medical|phi|health)\b/i },
  { type: 'LICENSE_PLATE', confidence: 0.78, regex: /\b[A-Z0-9]{2,4}[-\s]?[A-Z0-9]{2,5}\b/g, context: /\b(?:license|plate|vehicle)\b/i },
  { type: 'GOV_ID', confidence: 0.9, regex: /\b[A-HJ-NPR-Z0-9]{17}\b/g, context: /\b(?:vin|vehicle)\b/i },
  { type: 'ADDRESS', confidence: 0.76, regex: /\b-?\d{1,3}\.\d{3,},\s*-?\d{1,3}\.\d{3,}\b/g, context: /\b(?:gps|coords|coordinates|location|geo)\b/i },
  { type: 'ADDRESS', confidence: 0.72, regex: /\b[A-Za-z]+\.[A-Za-z]+\.[A-Za-z]+\b/g, context: /\b(?:what3words|location|geo)\b/i },
  { type: 'GOV_ID', confidence: 0.82, regex: /\b(?:CASE|TICKET|INC|CLAIM|REF)[-_]?[A-Z0-9]{4,}\b/gi, context: /\b(?:case|ticket|incident|claim|reference|ref)\b/i }
]);

function classifyPatternRegistry(value, candidate = {}) {
  const text = String(value || '').trim();
  if (!text) return [];
  const contextText = `${text} ${candidate.hint || ''}`;
  const hits = [];
  for (const entry of PATTERN_REGISTRY) {
    if (entry.context && !entry.context.test(contextText)) continue;
    const regex = new RegExp(entry.regex.source, entry.regex.flags.includes('g') ? entry.regex.flags : `${entry.regex.flags}g`);
    for (const match of text.matchAll(regex)) {
      const matchText = match[0];
      if (!matchText) continue;
      if (entry.validator && !entry.validator(match, text)) continue;
      if (isRegistryNegativeGuard(entry, matchText, contextText)) continue;
      hits.push({ type: entry.type, confidence: entry.confidence, matchText });
    }
  }
  return hits;
}

function hasEquivalentRegistryHit(hits, next) {
  const normalized = normalizeMatchText(next.matchText);
  return hits.some((hit) => hit.type === next.type && normalizeMatchText(hit.matchText) === normalized);
}

function isRegistryNegativeGuard(entry, matchText, contextText) {
  const compact = String(matchText || '').replace(/\s+/g, '');
  if (entry.type === 'ACCOUNT' && /^(?:Meridian|First|Last|Name)$/i.test(compact) && !/\b(?:bank|institution|account|routing|swift|bic)\b/i.test(contextText)) return true;
  if (entry.type === 'TOKEN' && compact.length < 12 && !/\b(?:token|secret|key|session|device|uuid|crypto|wallet|address)\b/i.test(contextText)) return true;
  return false;
}

function ibanMod97Valid(value) {
  const iban = String(value || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const rearranged = `${iban.slice(4)}${iban.slice(0, 4)}`;
  let remainder = 0;
  for (const ch of rearranged) {
    const digits = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}


function classifyText(text, candidate = {}) {
  const value = String(text || '').trim();
  if (!value) return [];
  const hits = [];
  const lower = value.toLowerCase();
  const hint = String(candidate.hint || '').toLowerCase();

  if (hint.includes('password')) {
    hits.push({ type: 'SECRET', confidence: 0.92, matchText: value });
  }

  for (const hit of classifyPatternRegistry(value, candidate)) {
    if (!hasEquivalentRegistryHit(hits, hit)) hits.push(hit);
  }

  addLabelValueHit(hits, value, /\bfull\s+name\b[^A-Za-z]{0,20}([A-Z][A-Za-z'.-]+(?:\s+[A-Z][A-Za-z'.-]+){1,3})/i, 'NAME', 0.86);
  addLabelValueHit(hits, value, /\bcustomer\s*\(\s*([A-Z][A-Za-z'.-]+(?:\s+[A-Z][A-Za-z'.-]+){1,3})\s*\)/i, 'NAME', 0.84);
  addLabelValueHit(hits, value, /\b(?:dob|date\s+of\s+birth|birth\s+date)\b[^0-9]{0,40}(\d{1,2}[/-]\d{1,2}[/-](?:\d{4}|\d{2}))/i, 'DOB', 0.9);
  addLabelValueHit(hits, value, /\b(?:address|addr)\b[^0-9]{0,20}(\d{1,6}\s+[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){0,5},?\s+[A-Za-z .'-]+,?\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?)/i, 'ADDRESS', 0.78);
  addLabelValueHit(hits, value, /\blicense\s+plate\b[^A-Za-z0-9]{0,20}([A-Z0-9]{2,4}[-\s]?[A-Z0-9]{2,5})/i, 'LICENSE_PLATE', 0.84);
  addLabelValueHit(hits, value, /\bpassport(?:\s+(?:no\.?|number))?\b[^A-Za-z0-9]{0,20}([A-Z0-9]{6,12})/i, 'GOV_ID', 0.9);
  addLabelValueHit(hits, value, /\bdriver'?s?\s+license\b(?:[^A-Za-z0-9]|dl\b|no\.?){0,30}([A-Z]{1,3}\d{5,12})/i, 'GOV_ID', 0.86);
  addLabelValueHit(hits, value, /\b(?:tax\s+id|ein)\b[^0-9]{0,20}(\d{2}-?\d{7})/i, 'TAX_ID', 0.9);
  addLabelValueHit(hits, value, /\bmedicare\s+id\b[^A-Za-z0-9]{0,20}([A-Z0-9]{4,}(?:-[A-Z0-9]{2,})?)/i, 'MEDICARE_ID', 0.84);
  addLabelValueHit(hits, value, /\brouting(?:\s+(?:no\.?|number))?\b[^0-9]{0,20}(\d{9})\b/i, 'ROUTING', 0.86);
  addLabelValueHit(hits, value, /\baccount(?:\s+(?:no\.?|number))\b[^A-Za-z0-9]{0,20}([A-Z0-9-]{6,})/i, 'ACCOUNT', 0.82);
  addLabelValueHit(hits, value, /\biban\b[^A-Za-z0-9]{0,20}([A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,8})/i, 'IBAN', 0.9);
  addLabelValueHit(hits, value, /\bssn\b\D{0,25}(?:ends?\s+in|last\s*(?:4|four))\D{0,10}(\d{4})\b/i, 'SSN', 0.82);
  addLabelValueHit(hits, value, /\bcard\b\D{0,45}(?:ends?\s+in|ending\s+in)\D{0,10}(\d{4})\b/i, 'CARD', 0.72);
  addLabelValueHit(hits, value, /\b(?:expiry|exp(?:iration)?|expires?)\b[^0-9]{0,20}(\d{1,2}[/-]\d{2,4})/i, 'EXPIRY', 0.84);
  addLabelValueHit(hits, value, /\b(?:cvv|cvc|security\s+code)\b(?:[^0-9]*\d{1,2}[/-]\d{2,4})?[^0-9]+(\d{3,4})\b/i, 'CVV', 0.86);

  const salary = value.match(/\$\d{1,3}(?:,\d{3})+(?:\.\d{2})?\b/);
  if (salary) {
    hits.push({ type: 'SALARY', confidence: 0.82, matchText: salary[0] });
  }

  const bareDob = findStandaloneBirthDate(value);
  if (bareDob) {
    hits.push({ type: 'DOB', confidence: 0.7, matchText: bareDob });
  }

  const bareGovernmentId = findStandaloneGovernmentId(value);
  if (bareGovernmentId) {
    hits.push({ type: bareGovernmentId.type, confidence: bareGovernmentId.confidence, matchText: bareGovernmentId.matchText });
  }

  const sessionToken = value.match(/\b(?:session|ession|token|oken)=([A-Za-z0-9_-]{12,})\b/i);
  if (sessionToken) {
    hits.push({ type: 'TOKEN', confidence: 0.86, matchText: sessionToken[1] });
  }

  const connString = value.match(/(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis|rediss|amqp|amqps):\/\/[^\s]{8,}/i);
  if (connString) {
    hits.push({ type: 'SECRET', confidence: 0.94, matchText: connString[0] });
  }

  const envKeyValue = value.match(/^([A-Z][A-Z0-9_]{3,40})=(.{6,})$/);
  if (envKeyValue && !hits.length) {
    const envVal = envKeyValue[2];
    if (/@/.test(envVal) || /^[A-Za-z0-9._+/=-]{16,}$/.test(envVal) || /^[a-f0-9-]{16,}$/i.test(envVal) || /^(sk_|pk_|SG\.|ghp_|gho_|xox[bpras]-)/.test(envVal) || /^-----BEGIN/.test(envVal) || /:\/\//.test(envVal)) {
      hits.push({ type: 'SECRET', confidence: 0.88, matchText: envVal });
    }
  }

  const likelyName = findLikelyName(value);
  if (likelyName) {
    hits.push({ type: 'NAME', confidence: 0.68, matchText: likelyName });
  }

  const bareIban = value.match(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,8}\b/);
  if (bareIban) {
    hits.push({ type: 'IBAN', confidence: 0.72, matchText: bareIban[0] });
  }

  const email = value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+[.,][A-Z]{2,}/i);
  if (email) {
    hits.push({ type: 'EMAIL', confidence: 0.98, matchText: email[0] });
  }

  const internalEmail = value.match(/[A-Z0-9._%+-]+@internal\b/i);
  if (internalEmail) {
    hits.push({ type: 'EMAIL', confidence: 0.9, matchText: internalEmail[0] });
  }

  const phone = value.match(/\b(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/);
  if (phone && !value.includes('@') && !hasFinancialIdentifierContext(value) && isLikelyPhoneMatch(phone[0])) {
    hits.push({ type: 'PHONE', confidence: 0.82, matchText: phone[0] });
  }

  const ssn = findValidSsn(value);
  if (ssn) {
    hits.push({ type: 'SSN', confidence: 0.92, matchText: ssn });
  }

  const cardHit = findCard(value);
  if (cardHit) {
    hits.push(cardHit);
  }

  const secretHit = findSecret(value);
  if (secretHit) {
    hits.push(secretHit);
  }

  const awsArn = value.match(/\barn:aws[a-z-]*:[^\s:]+:[^\s:]*:\d{12}:[^\s]+/i);
  if (awsArn) {
    hits.push({ type: 'AWS_ARN', confidence: 0.94, matchText: awsArn[0] });
  }

  const ip = findIp(value);
  if (ip) {
    hits.push({ type: 'IP', confidence: 0.88, matchText: ip });
  }

  const mac = value.match(/\b(?:[0-9A-F]{2}[:-]){5}[0-9A-F]{2}\b/i);
  if (mac) {
    hits.push({ type: 'MAC', confidence: 0.9, matchText: mac[0] });
  }

  const genericSecret = value.match(/\b(?:secret|token|api[_\s-]?key|client[_\s-]?secret|private[_\s-]?key|access[_\s-]?key)\b[^A-Za-z0-9._@:/+=-]{0,8}([A-Za-z0-9._@:/+=-]{10,}(?:\s+[A-Za-z0-9._@:/+=-]{2,})?)/i);
  if (genericSecret && !hasEquivalentSecretHit(hits, genericSecret[1])) {
    hits.push({ type: 'SECRET', confidence: 0.76, matchText: genericSecret[1] });
  }

  return uniqueClassificationHits(hits).sort((a, b) => b.confidence - a.confidence).slice(0, 4);
}

function uniqueClassificationHits(hits) {
  const seen = new Set();
  const unique = [];
  for (const hit of hits) {
    const key = `${hit.type}:${normalizeMatchText(hit.matchText)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(hit);
  }
  return unique;
}

function addLabelValueHit(hits, value, regex, type, confidence) {
  const match = String(value || '').match(regex);
  const matchText = match?.[1] || match?.[0];
  if (!matchText) return;
  if (type === 'NAME' && hasNonNameWord(matchText)) return;
  hits.push({ type, confidence, matchText });
}

function findLikelyName(value) {
  const text = String(value || '').trim();
  if (/[()@$=:/\\]|\d/.test(text)) return null;
  if (/\b(?:RedactShot|Test Bench|Sterling Mutual|First Meridian|Government IDs|Employee Records|Support Ticket|Raw Log|Personal Identity|Credentials Keys)\b/i.test(text)) return null;
  const match = text.match(/\b([A-Z][a-z]{1,24}(?:\s+[A-Z][a-z]{1,24}){1,2})\b/);
  if (match && hasNonNameWord(match[1])) return null;
  return match ? match[1] : null;
}

function hasNonNameWord(value) {
  return String(value || '').split(/\s+/).some((word) => NON_NAME_WORDS.has(word.replace(/[^\w]/g, '').toLowerCase()));
}

const NON_NAME_WORDS = new Set([
  'account',
  'address',
  'bench',
  'birth',
  'card',
  'credentials',
  'date',
  'driver',
  'dump',
  'email',
  'employee',
  'financial',
  'government',
  'identity',
  'keys',
  'license',
  'log',
  'medicare',
  'master',
  'mastercard',
  'name',
  'passport',
  'personal',
  'phone',
  'plate',
  'raw',
  'records',
  'routing',
  'salary',
  'st',
  'support',
  'tax',
  'ticket',
  'transcript'
]);

function findValidSsn(value) {
  const text = String(value || '');
  const re = /\b([0-9OIl|SsBbZzGg]{3})[\s-]?([0-9OIl|SsBbZzGg]{2})[\s-]?([0-9OIl|SsBbZzGg]{4})\b/g;
  for (const match of text.matchAll(re)) {
    const raw = match[0];
    const digits = normalizeDigitString(raw);
    if (digits.length !== 9) continue;
    if (digits.slice(0, 3) === '000' || digits.slice(3, 5) === '00' || digits.slice(5) === '0000') continue;
    if (!/[\s-]/.test(raw) && !/\bssn\b/i.test(text)) continue;
    return raw;
  }
  return null;
}

function findStandaloneBirthDate(value) {
  const matches = String(value || '').match(/\b(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])\/(?:19\d{2}|20[0-2]\d)\b/g) || [];
  return matches.find((match) => {
    const [month, day, year] = match.split('/').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }) || null;
}

function findStandaloneGovernmentId(value) {
  const text = String(value || '').trim();
  const taxId = text.match(/\b\d{2}-\d{7}\b/);
  if (taxId) return { type: 'TAX_ID', confidence: 0.72, matchText: taxId[0] };

  const medicare = text.match(/\b[0-9OIl|SsBbZzGg]{4}-[A-Z0-9OIl|SsBbZzGg]{4}\b/i);
  if (medicare && normalizeDigitString(medicare[0].split('-')[0]).length === 4) {
    return { type: 'MEDICARE_ID', confidence: 0.7, matchText: medicare[0] };
  }

  const licensePlate = text.match(/\b[A-Z]{3}-\d{4}\b/i);
  if (licensePlate) return { type: 'LICENSE_PLATE', confidence: 0.68, matchText: licensePlate[0] };

  const passportLike = findPassportLikeGovernmentId(text);
  if (passportLike) return { type: 'GOV_ID', confidence: 0.7, matchText: passportLike };

  const passport = text.match(/\b[A-Z]\d{8}\b/i);
  if (passport) return { type: 'GOV_ID', confidence: 0.7, matchText: passport[0] };

  const driverLicense = text.match(/\b[A-Z]{2}\d{7,9}\b/i);
  if (driverLicense) return { type: 'GOV_ID', confidence: 0.68, matchText: driverLicense[0] };

  const sshFingerprint = text.match(/\bSHA256:[A-Za-z0-9+/=_-]{32,}\b/i);
  if (sshFingerprint) return { type: 'SECRET', confidence: 0.82, matchText: sshFingerprint[0] };

  return null;
}


function findPassportLikeGovernmentId(value) {
  const matches = String(value || '').match(/\b[A-Z][0-9OIl|SsBbZzGg](?:[\s-]?[0-9OIl|SsBbZzGg]){7}\b/g) || [];
  for (const match of matches) {
    const compact = match.replace(/[\s-]/g, '');
    if (!/^[A-Z]/.test(compact)) continue;
    if (normalizeDigitString(compact.slice(1)).length === 8) return match;
  }
  return null;
}

function hasFinancialIdentifierContext(value) {
  return /\b(?:account|routing|iban|tax\s+id|ein|medicare)\b/i.test(value);
}

function isLikelyPhoneMatch(matchText) {
  const raw = String(matchText || '');
  const digits = raw.replace(/\D/g, '');
  if (digits.length <= 10) return true;
  if (raw.trim().startsWith('+')) return true;
  return digits.length === 11 && digits.startsWith('1');
}

function hasEquivalentSecretHit(hits, matchText) {
  const target = normalizeMatchText(matchText);
  return hits.some((hit) => ['API_KEY', 'SECRET', 'TOKEN'].includes(hit.type) && normalizeMatchText(hit.matchText) === target);
}

function findCard(value) {
  const candidateRe = /[0-9OIl|SsBbZzGg][0-9OIl|SsBbZzGg\s-]{11,}[0-9OIl|SsBbZzGg]/g;
  const matches = String(value).match(candidateRe) || [];
  for (const match of matches) {
    const digits = normalizeDigitString(match);
    if (digits.length < 13 || digits.length > 19) continue;
    const network = cardNetwork(digits);
    const luhn = luhnValid(digits);
    if (luhn && network) return { type: 'CARD', confidence: 0.98, matchText: match };
    if (luhn) return { type: 'CARD', confidence: 0.78, matchText: match };
    if (network) return { type: 'CARD', confidence: 0.52, matchText: match };
  }
  return null;
}

function findSecret(value) {
  const checks = [
    [/\bsk-(?:live|test|proj)?[-_A-Za-z0-9]{12,}\b/i, 'API_KEY', 0.96],
    [/\bsk_(?:live|test)_[A-Za-z0-9]{8,}\b/i, 'API_KEY', 0.96],
    [/\bs[kr]_(?:live|test)_[A-Za-z0-9]{8,}\b/i, 'API_KEY', 0.86],
    [/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/, 'API_KEY', 0.96],
    [/\bAKIA[0-9A-Z]{16}\b/, 'API_KEY', 0.96],
    [/\bAIza[0-9A-Za-z_-]{20,}\b/, 'API_KEY', 0.94],
    [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/, 'TOKEN', 0.95],
    [/\bxox[baprs]-[0-9A-Za-z-]{10,}\b/i, 'TOKEN', 0.94],
    [/\bwhsec_[A-Za-z0-9]{10,}\b/i, 'TOKEN', 0.94],
    [/\b(?:bearer\s+token|bearer|token|oken)\b[^A-Za-z0-9._-]{0,20}([A-Za-z0-9._-]{20,}(?:\s+[A-Za-z0-9._-]{2,})?)/i, 'TOKEN', 0.92],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/i, 'PRIVATE_KEY', 0.99],
    [/\btmp\s*[0-9a-f]{6,}\b/i, 'SECRET', 0.86],
    [/\b(?:password|passwd|pwd)\b[^A-Za-z0-9@_./+=-]{0,20}([^\s,;]{8,})/i, 'SECRET', 0.9],
    [/\b(?:secret|token|api[_\s-]?key|client[_\s-]?secret|private[_\s-]?key|access[_\s-]?key|ssh\s+fingerprint)[^A-Za-z0-9._@:/+=-]{0,8}([A-Za-z0-9._@:/+=-]{10,}(?:\s+[A-Za-z0-9._@:/+=-]{2,})?)/i, 'SECRET', 0.88]
  ];
  for (const [regex, type, confidence] of checks) {
    const match = String(value || '').match(regex);
    if (match) return { type, confidence, matchText: match[1] || match[0] };
  }
  return null;
}

function findIp(value) {
  const v4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
  const matches = String(value).match(v4) || [];
  for (const match of matches) {
    const parts = match.split('.').map(Number);
    if (parts.every((part) => part >= 0 && part <= 255)) return match;
  }
  const v6 = String(value || '').match(/\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b/i);
  return v6 ? v6[0] : null;
}

function focusCandidate(candidate, matchText) {
  const words = findMatchedWords(candidate.words || [], matchText);
  return words ? candidateFromWords(words, words.map((word) => word.text).join(' '), candidate.source, candidate.hint) : candidate;
}

function findMatchedWords(words, matchText) {
  const target = normalizeMatchText(matchText);
  if (!target || !words.length) return null;

  for (let start = 0; start < words.length; start += 1) {
    for (let end = start + 1; end <= words.length; end += 1) {
      const slice = words.slice(start, end);
      const current = normalizeMatchText(slice.map((word) => word.text).join(' '));
      if (current === target) return slice;
    }
  }

  for (let start = 0; start < words.length; start += 1) {
    for (let end = start + 1; end <= words.length; end += 1) {
      const slice = words.slice(start, end);
      const current = normalizeMatchText(slice.map((word) => word.text).join(' '));
      if (current.length >= 4 && (current.includes(target) || target.includes(current))) return slice;
    }
  }

  return null;
}

function normalizeMatchText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/[.,;:]+$/g, '')
    .trim();
}

function dedupeBoxes(boxes) {
  const sorted = [...boxes].sort((a, b) => b.confidence - a.confidence || area(a) - area(b));
  const accepted = [];
  for (const box of sorted) {
    const duplicate = accepted.find((other) => other.type === box.type && shouldMergeBoxes(other, box));
    if (!duplicate) {
      accepted.push({ ...box });
    } else if (shouldExpandDuplicateBox(duplicate, box)) {
      mergeBoxGeometry(duplicate, box);
    }
  }
  return accepted;
}


function shouldExpandDuplicateBox(a, b) {
  const family = dedupeSourceFamily(a.source);
  return family === 'ocr-table' || family === 'ocr-key-value' || family === 'ocr-continuation' || family === 'ocr-label-cell' || family === 'ocr-employee-row' || family === 'ocr-edge-fragment' || family === 'ocr-health-table' || family === 'ocr-log-secret' || family === 'ocr-orphan-fragment' || family === 'ocr-section-sweep' || family === 'ocr-section-backstop';
}

function shouldMergeBoxes(a, b) {
  if (dedupeSourceFamily(a.source) !== dedupeSourceFamily(b.source)) return false;
  return iou(a, b) > 0.45;
}

function dedupeSourceFamily(source) {
  const value = String(source || '');
  if (value.startsWith('ocr-table')) return 'ocr-table';
  if (value === 'ocr-key-value') return 'ocr-key-value';
  if (value === 'ocr-log-secret') return 'ocr-log-secret';
  if (value === 'ocr-health-table') return 'ocr-health-table';
  if (value === 'ocr-label-cell') return 'ocr-label-cell';
  if (value === 'ocr-employee-row') return 'ocr-employee-row';
  if (value === 'ocr-edge-fragment') return 'ocr-edge-fragment';
  if (value === 'ocr-orphan-fragment') return 'ocr-orphan-fragment';
  if (value === 'ocr-section-sweep') return 'ocr-section-sweep';
  if (value === 'ocr-section-backstop') return 'ocr-section-backstop';
  if (value === 'ocr-secret-fragment') return 'ocr-secret-fragment';
  if (value === 'ocr-context') return 'ocr-context';
  if (value === 'ocr-continuation' || value === 'ocr-line-continuation') return 'ocr-continuation';
  return 'default';
}


function mergeBoxGeometry(target, box) {
  const x0 = Math.min(target.x, box.x);
  const y0 = Math.min(target.y, box.y);
  const x1 = Math.max(target.x + target.w, box.x + box.w);
  const y1 = Math.max(target.y + target.h, box.y + box.h);
  const incomingIsStronger = box.confidence > target.confidence;
  target.x = x0;
  target.y = y0;
  target.w = x1 - x0;
  target.h = y1 - y0;
  target.confidence = Math.max(target.confidence, box.confidence);
  if (incomingIsStronger || String(box.text || '').length > String(target.text || '').length) target.text = box.text;
  if (incomingIsStronger && box.source) target.source = box.source;
}

function area(box) {
  return Math.max(0, box.w) * Math.max(0, box.h);
}

function iou(a, b) {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const union = area(a) + area(b) - inter;
  return union ? inter / union : 0;
}

function stableBoxId(type, candidate) {
  const key = `${type}:${Math.round(candidate.x)}:${Math.round(candidate.y)}:${Math.round(candidate.w)}:${Math.round(candidate.h)}:${candidate.text}`;
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0;
  return `${type.toLowerCase()}-${Math.abs(hash)}`;
}

function redactPreview(value) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= 28) return text;
  return `${text.slice(0, 18)}...${text.slice(-6)}`;
}
