import { t } from './i18n';

const variables = /\{\{(time|cursor)\}\}|\{\{date\}\}([+-][\p{L}\d+-]*)?/gu;

// A style boundary can split a variable across adjacent ProseMirror text nodes.
// Keep the first character's style on the value and leave other text untouched.
export function joinVariables<T extends { type?: string; text?: string }>(nodes: T[]) {
  const result: T[] = [];
  for (let i = 0; i < nodes.length; ) {
    const first = i++;
    if (nodes[first].type !== 'text') {
      result.push(nodes[first]);
      continue;
    }
    while (nodes[i]?.type === 'text') i++;
    if (i === first + 1) {
      result.push(nodes[first]);
      continue;
    }
    const run = nodes.slice(first, i);
    const raw = run.map((n) => n.text).join('');
    const matches = raw.matchAll(variables);
    let match = matches.next().value;
    let from = 0,
      end = 0;
    for (const node of run) {
      end += node.text?.length ?? 0;
      let to = end;
      while (match && match.index < end) {
        to = Math.max(to, match.index + match[0].length);
        match = matches.next().value;
      }
      if (to > from) {
        result.push({ ...node, text: raw.slice(from, to) });
        from = to;
      }
    }
  }
  return result;
}

// Calculate a civil date independently of midnight and DST transitions.
export function fillTemplate(text: string, now: Date) {
  const invalid = () => {
    throw Error(t('Invalid date expression', 'Biểu thức ngày không hợp lệ') + ' · {{date}}+1d');
  };
  const two = (n: number) => String(n).padStart(2, '0');
  if (/\{\{date(?!\}\})/i.test(text)) invalid();
  return text.replace(variables, (_, field: string, offset?: string) => {
    if (field === 'time') return two(now.getHours()) + ':' + two(now.getMinutes());
    if (field === 'cursor') return '';
    const day = new Date(0);
    day.setUTCFullYear(now.getFullYear(), now.getMonth(), now.getDate());
    if (offset) {
      if (!/^[+-]\d+[dwmy]$/.test(offset)) invalid();
      const amount = Number(offset.slice(0, -1)),
        unit = offset.at(-1);
      if (!Number.isSafeInteger(amount)) invalid();
      if (unit === 'd' || unit === 'w') day.setUTCDate(day.getUTCDate() + amount * (unit === 'w' ? 7 : 1));
      else {
        const target = day.getUTCMonth() + amount * (unit === 'y' ? 12 : 1);
        const original = day.getUTCDate();
        day.setUTCMonth(target + 1, 0);
        day.setUTCDate(Math.min(original, day.getUTCDate()));
      }
    }
    const year = day.getUTCFullYear();
    if (!Number.isFinite(year) || year < 1 || year > 9999) invalid();
    return two(day.getUTCDate()) + '/' + two(day.getUTCMonth() + 1) + '/' + String(year).padStart(4, '0');
  });
}
