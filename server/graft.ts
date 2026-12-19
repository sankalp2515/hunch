/**
 * Turns a small program the model wrote for one panel into an OpenUI patch for the screen it belongs to.
 *
 * Asked to edit a whole screen, models redraw or drop parts of it. Here the model only ever writes the panel
 * the question is about, as its own little program. This gives it fresh statement names, hangs it in the right
 * place, and leaves every other statement alone, so a question can never damage the rest of the screen.
 */
export interface Statement { name: string; value: string }

const START = /^\s*(\$?[A-Za-z_]\w*)\s*=(?!=)\s*(.*)$/;

export function statementsOf(program: string): Statement[] {
  const out: Statement[] = [];
  for (const line of program.split("\n")) {
    if (/^\s*```/.test(line)) continue;
    const m = line.match(START);
    if (m) out.push({ name: m[1], value: m[2] });
    else if (out.length && line.trim()) out[out.length - 1].value += "\n" + line;
  }
  return out;
}

const TOKEN = /"(?:[^"\\]|\\.)*"|\$?[A-Za-z_]\w*/g;

/** Renames references, never text inside quotes. */
const rename = (value: string, names: Map<string, string>) => value.replace(TOKEN, (t) => (t[0] === '"' ? t : names.get(t) ?? t));

/** Names listed in the screen's root statement, such as lenses, talk, fresh, next. */
function rootOf(program: Statement[]): { title: string; blocks: string[] } | null {
  const value = program.find((s) => s.name === "root")?.value ?? "";
  const m = value.match(/^Hunt\(\s*("(?:[^"\\]|\\.)*")\s*,\s*\[([^\]]*)\]/);
  return m ? { title: m[1], blocks: m[2].split(",").map((x) => x.trim()).filter(Boolean) } : null;
}
const viewNamed = (program: Statement[], id: string) => program.find((s) => new RegExp(`^View\\(\\s*"${id}"`).test(s.value))?.name;

/** A root statement without any view but the conversations. A first answer sometimes adds a money view nobody searched for. Null when there is nothing to remove. */
export function withoutExtraViews(program: string): string | null {
  const all = statementsOf(program);
  const root = rootOf(all);
  const talk = viewNamed(all, "talk");
  if (!root || !talk) return null;
  const extra = new Set(all.filter((s) => s.value.startsWith("View(") && s.name !== talk).map((s) => s.name));
  const kept = root.blocks.filter((b) => !extra.has(b) && all.some((s) => s.name === b));
  return kept.length === root.blocks.length ? null : `root = Hunt(${root.title}, [${kept.join(", ")}])`;
}

/** The patch that puts a `panel` program (rooted at Money, or at the talk View) on the screen. Null when either can't be read. */
export function graft(screen: string, panel: string, kind: "money" | "talk"): string | null {
  const before = statementsOf(screen);
  const root = rootOf(before);
  const talk = viewNamed(before, "talk");
  const parts = statementsOf(panel).filter((s) => s.name[0] !== "$");
  if (!root || !talk || !parts.some((s) => s.name === "root")) return null;

  // Names no statement on the screen uses, so nothing that stays can be overwritten.
  const taken = new Set(before.map((s) => s.name));
  let n = 1;
  while ([...taken].some((t) => t.startsWith(`${kind}${n}_`))) n++;
  const names = new Map(parts.map((s) => [s.name, `${kind}${n}_${s.name}`]));
  const body = parts.map((s) => `${names.get(s.name)} = ${rename(s.value, names)}`);
  const top = names.get("root")!;

  if (kind === "talk") return [`$view = "talk"`, `${talk} = ${rename(parts.find((s) => s.name === "root")!.value, names)}`, ...body.filter((l) => !l.startsWith(`${top} =`))].join("\n");

  const money = viewNamed(before, "money") ?? "money";
  const blocks = root.blocks.filter((b) => b !== money && taken.has(b));
  blocks.splice(blocks.indexOf(talk) + 1, 0, money);
  return [`root = Hunt(${root.title}, [${blocks.join(", ")}])`, `$view = "money"`, `${money} = View("money", $view, [${top}])`, ...body].join("\n");
}
