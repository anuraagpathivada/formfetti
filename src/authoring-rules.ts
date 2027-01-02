// Pega's rules for the authoring tool's calls that both sides need: the studio page (src/pega-authoring.ts,
// src/pega-setup.ts) and the authoring server's guards (src/authoring-server.ts, also inside the setup helper). No
// imports, so the server and the helper bundle stay free of studio code.

/** Pega's branch ID rules: "Trim it, require 3–16 characters, allow only letters, numbers, `_`, and `-`, require an
 *  alphanumeric first character, and reject `px`, `py`, and `pz` prefixes" (methodology-rule-authoring SKILL.md:59-62). */
export function branchProblem(branchID: string): string {
  const id = branchID.trim();
  if (!id) return 'Enter a branch the application already has.';
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,15}$/.test(id)) return 'Use 3 to 16 letters, digits, _ or -, starting with a letter or digit.';
  if (/^p[xyz]/i.test(id)) return 'Branch names cannot start with px, py or pz.';
  return '';
}

/** The branches of the application stack in a get-application answer: `pyBranchID: X` items and the table form
 *  "pyBranchList[2]{pzIndexOwnerKey,pyBranchID,pyEditAtRuntime}:" with one CSV row per line (both seen on 26.1). */
export function branchesOf(appText: string): string[] {
  const branches = [...appText.matchAll(/pyBranchID: ([^\s"]+)/g)].map(match => match[1]);
  const lines = appText.split('\n');
  lines.forEach((line, index) => {
    const header = /^(\s*)pyBranchList\[(\d+)\]\{([^}]*)\}:\s*$/.exec(line);
    if (!header) return;
    const column = header[3].split(',').map(name => name.trim()).indexOf('pyBranchID');
    if (column < 0) return;
    for (const row of lines.slice(index + 1, index + 1 + Number(header[2]))) {
      const id = row.trim().split(',')[column]?.trim().replace(/^"|"$/g, '');
      if (id) branches.push(id);
    }
  });
  return [...new Set(branches)];
}

/** The current application's name in a get-application answer ("AppName: DIYRecipe", read live on 26.1.1). */
export const appNameOf = (appText: string) => /^AppName: (\S+)/m.exec(appText)?.[1] ?? '';

/** One top-level `key: value` of the tool's TOON text (JSON strings decoded), or undefined. */
export function toonField(text: string, key: string): string | undefined {
  const match = new RegExp(`^${key}: ?(.*)$`, 'm').exec(text);
  if (!match) return undefined;
  const value = match[1].trim();
  try { return value.startsWith('"') ? JSON.parse(value) as string : value; } catch { return value; }
}

/** The first cell of each row of a TOON `results[N]{…}:` table, by column. */
export function resultColumn(text: string, column: string): string[] {
  const lines = text.split('\n');
  const start = lines.findIndex(line => /^results\[\d+\]\{(.*)\}:$/.test(line));
  if (start < 0) return [];
  const columns = /^results\[\d+\]\{(.*)\}:$/.exec(lines[start])![1].split(',');
  const at = columns.indexOf(column);
  if (at < 0) return [];
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ') || line.startsWith('   ')) break;
    // Cells are CSV; the columns used here (item, insKey) never hold a comma inside quotes before them in Pega's answers,
    // but quoted cells are honoured anyway.
    const cells: string[] = [];
    let cell = '', quoted = false;
    for (let i = 2; i < line.length; i++) {
      const char = line[i];
      if (quoted) { if (char === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (char === '"') quoted = false; else cell += char; }
      else if (char === '"') quoted = true;
      else if (char === ',') { cells.push(cell); cell = ''; }
      else cell += char;
    }
    cells.push(cell);
    out.push(cells[at] ?? '');
  }
  return out;
}

/** The branch a branch ruleset belongs to ("DIYRecipe_Branch_BP-1" → "BP-1"), or '' for a base ruleset. */
export const branchOfRuleSet = (ruleSet: string) => /_Branch_(.+)$/.exec(ruleSet)?.[1] ?? '';
/** The base ruleset of a ruleset, branch or not ("DIYRecipe_Branch_BP-1" → "DIYRecipe"). */
/** Why a rule in `ruleSet` cannot be changed in `branch`, or ''. Pega's update-rule copies a rule from its base ruleset into
 *  the branch it is given (methodology-rule-authoring, update step 2), but refuses one that lives in another branch:
 *  "Branch ruleset not candidate" (live, pilot re-run 2026-12-12, ApproveRecipe in BP-1 → QA-PILOT). */
export function otherBranchProblem(ruleSet: string, branch: string, what = 'The rule'): string {
  const own = ruleSet.trim().match(/_Branch_(.+)$/)?.[1] ?? '';
  if (!own || own.toLowerCase() === branch.trim().toLowerCase()) return '';
  return `${what} lives in branch ${own} (ruleset ${ruleSet.trim()}), and Pega copies a rule into branch ${branch.trim()} only from its base ruleset, not from another branch (Pega answers "Branch ruleset not candidate"). Name branch ${own} here instead, or merge ${own} in Pega first. Nothing was changed.`;
}
export const baseOfRuleSet = (ruleSet: string) => ruleSet.trim().replace(/_Branch_.+$/, '');

/** The application's own classes in a get-application answer (read live on 26.1.1): each case type's implementation
 *  class and work pool (`CaseTypes[N]{name,implementationClass,prefix,poolName}:` rows) and the `DataClass:`,
 *  `LinkClass:`, `UIPagesClass:` lines. A rule the studio creates must sit on one of them or a class below one. */
export function appClassesOf(appText: string): string[] {
  const out: string[] = [];
  const lines = appText.split('\n');
  lines.forEach((line, index) => {
    const header = /^\s*CaseTypes\[(\d+)\]\{([^}]*)\}:\s*$/.exec(line);
    if (!header) return;
    const columns = header[2].split(',').map(name => name.trim());
    const wanted = ['implementationClass', 'poolName'].map(name => columns.indexOf(name)).filter(at => at >= 0);
    for (const row of lines.slice(index + 1, index + 1 + Number(header[1]))) {
      const cells = row.trim().split(',').map(cell => cell.trim().replace(/^"|"$/g, ''));
      for (const at of wanted) if (cells[at]) out.push(cells[at]);
    }
  });
  for (const key of ['DataClass', 'LinkClass', 'UIPagesClass']) { const value = toonField(appText, key); if (value) out.push(value); }
  return [...new Set(out)];
}

/** Is `className` one of `roots` or a class below one ("MyOrg-App-Work" covers "MyOrg-App-Work-Claim")? Case-insensitive. */
export const underClasses = (className: string, roots: string[]) => roots.some(root => className.toLowerCase() === root.toLowerCase() || className.toLowerCase().startsWith(`${root.toLowerCase()}-`));
