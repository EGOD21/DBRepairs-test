import Database from "@tauri-apps/plugin-sql";

let db: Database | null = null;

export async function getDatabase() {
  if (!db) db = await Database.load("sqlite:wirehead-erp.db");
  return db;
}
