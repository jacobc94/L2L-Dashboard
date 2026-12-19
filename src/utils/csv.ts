const cell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  // Spreadsheet apps treat a leading =, +, -, @, tab, or CR as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(',')).join('\n');
