import { normalizeSearchText } from "./board-catalog.js?v=20261119-1";

// Search identity only: never infer board or firmware compatibility from a match.
export function prepareQuery(value) {
  const text = normalizeSearchText(value);
  return { text, compact: text.replace(/\s/g, ""), tokens: text.split(" ").filter(Boolean) };
}
function field(value) {
  const text = normalizeSearchText(value);
  return { text, compact: text.replace(/\s/g, "") };
}
export function archiveStem(value) {
  return String(value ?? "").replace(/\.(?:zip|rar|7z|bin|rom|bio|cap|fd|hex)$/i, "");
}
export function indexSearchFields(identities, context = []) {
  return { identities: identities.map(field).filter(v => v.text), context: context.map(field).filter(v => v.text) };
}
export function rankSearchFields(index, query) {
  if (!query.text) return 0;
  const {text, compact, tokens} = query;
  const all = [...index.identities, ...index.context];
  const exact = index.identities.some(f => f.text === text || f.compact === compact);
  if (exact) return 10000;
  // Match a full identifier inside a longer file name, ignoring separator differences.
  // Joining adjacent tokens within one field avoids matching across unrelated fields.
  if (index.identities.some(f => {
    const parts = f.text.split(" ");
    for (let i = 0; i < parts.length; i++) {
      let joined = "";
      for (let j = i; j < parts.length && joined.length < compact.length; j++) {
        joined += parts[j];
        if (joined === compact) return true;
        if (!compact.startsWith(joined)) break;
      }
    }
    return false;
  })) return 5000;
  if (index.identities.some(f => f.compact.startsWith(compact))) return 1000;
  if (index.identities.some(f => f.compact.includes(compact))) return 500;
  if (all.some(f => f.compact.includes(compact))) return 100;
  return tokens.every(t => all.some(f => f.text.includes(t) || f.compact.includes(t))) ? 50 : 0;
}
