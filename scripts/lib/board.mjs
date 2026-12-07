// Which board a script works on: the one named with --title, otherwise config.json's
// defaultProject (owner and number), the board the page opens first. Shared by the scripts
// that read or set up a board (discussions, claude-requests, meetings, live-check).
import { readFileSync } from 'node:fs';

/** The way the board is chosen, from the command's options and config.json. Pure, so it is tested. */
export function boardChoice(args, config) {
  if (typeof args?.title === 'string' && args.title.trim()) return { by: 'title', title: args.title.trim() };
  const d = config?.defaultProject;
  if (d && typeof d.owner === 'string' && d.owner.trim() && Number.isInteger(d.number) && d.number > 0) {
    return { by: 'default', owner: d.owner.trim(), number: d.number };
  }
  return { by: 'none' };
}

/** config.json beside the page's other public files; {} when it cannot be read. */
export function readConfig() {
  try {
    return JSON.parse(readFileSync(new URL('../../public/config.json', import.meta.url), 'utf8'));
  } catch {
    return {};
  }
}

/**
 * The board itself: { id, number, title, owner } or an error message. `projects` are the
 * boards the signed-in account lists (theirs and their organizations'); `readDefault` asks
 * GitHub for a board by owner and number, for a board the account does not list as its own.
 */
export async function findBoard(args, config, projects, readDefault) {
  const choice = boardChoice(args, config);
  if (choice.by === 'title') {
    const ref = projects.find((p) => p.title === choice.title);
    return ref ? { ref } : { error: `No board titled "${choice.title}". Boards this account can open: ${projects.map((p) => p.title).join('; ') || '(none)'}` };
  }
  if (choice.by === 'default') {
    const own = projects.find((p) => p.number === choice.number && (p.owner?.login ?? '').toLowerCase() === choice.owner.toLowerCase());
    if (own) return { ref: own };
    const ref = await readDefault(choice.owner, choice.number).catch(() => null);
    return ref ? { ref } : { error: `config.json's board ${choice.owner} #${choice.number} is not visible to this account. Name another with --title "<board title>".` };
  }
  return { error: 'No board named: pass --title "<board title>", or set defaultProject in public/config.json.' };
}
