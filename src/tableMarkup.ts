import { parseCsv } from "./csv";

// DOM text nodes escape every cell, so a cell can never inject markup into the print view.
// insertRow()/insertCell() are quadratic on large tables; append() is linear.
export function tableMarkup(rows: readonly (readonly string[])[]): string {
  const table = document.createElement("table");
  const body = document.createElement("tbody");
  table.append(body);

  for (const row of rows) {
    const line = document.createElement("tr");

    for (const cell of row) {
      const td = document.createElement("td");
      td.textContent = cell;
      line.append(td);
    }

    body.append(line);
  }

  return table.outerHTML;
}

export function csvMarkup(text: string, delimiter?: string): string {
  return tableMarkup(parseCsv(text, delimiter).rows.map(row => row.cells.map(cell => cell.value)));
}
