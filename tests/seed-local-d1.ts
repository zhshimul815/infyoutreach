/** Seed a wrangler local-D1 sqlite file with the demo data (arg: db path). */
async function main() {
  process.env.INFYOUTREACH_DB_PATH = process.argv[2];
  process.env.INFYOUTREACH_DEMO = "1";
  process.env.APP_SECRET = "wrangler-run-secret";
  const { getDb, q1 } = await import("../src/lib/db");
  const db = await getDb();
  const owner = await q1(db, "SELECT email FROM users LIMIT 1");
  console.log("seeded owner:", owner);
}
main().catch((e) => { console.error(e); process.exit(1); });
