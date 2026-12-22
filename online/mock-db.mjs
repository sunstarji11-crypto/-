// Local test adapter. Hosted requests use the provisioned D1 binding.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function database() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("./drizzle/0000_games.sql", import.meta.url), "utf8"));
  return {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      return {bind(...args) {
        return {first: async () => stmt.get(...args), run: async () => stmt.run(...args)};
      }};
    }
  };
}
