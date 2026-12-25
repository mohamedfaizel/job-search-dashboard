/**
 * Some AI chats cut a long paste: the Gemini web chat keeps only the start of a long prompt.
 * A prompt longer than the chat takes is split into parts at paragraph breaks. Each part says
 * which one it is, and all but the last ask the chat only to say OK and wait for the next one.
 */

/** Room each part keeps for the line that says which part it is. */
const HEADER_ROOM = 300;

const header = (n: number, total: number) =>
  n < total
    ? `Part ${String(n)} of ${String(total)} of my request. Do not start yet: reply only "OK, send part ${String(n + 1)}" and wait for the next part.`
    : `Part ${String(n)} of ${String(total)}, the last part of my request. Now do everything the parts ask, in one reply.`;

/** Splits text into pieces of at most `size` characters, at paragraph or line breaks. */
function pieces(text: string, size: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > size) {
    const window = rest.slice(0, size);
    // Prefer the last paragraph break, then the last line break; a very long line is cut as is.
    const cut = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('\n'));
    const at = cut > size / 2 ? cut : size;
    out.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).trimStart();
  }
  if (rest) out.push(rest);
  return out;
}

/** The prompt as one part when it fits the chat, else as numbered parts that each fit. */
export function promptParts(prompt: string, limit: number): string[] {
  if (prompt.length <= limit) return [prompt];
  const body = pieces(prompt, Math.max(1000, limit - HEADER_ROOM));
  return body.map((piece, i) => `${header(i + 1, body.length)}\n\n${piece}`);
}
