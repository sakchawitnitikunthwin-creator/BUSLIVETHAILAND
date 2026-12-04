import { rebuildTestDatabase, testDbName } from "./database";

export default async function setup(): Promise<void> {
  const { migrations } = await rebuildTestDatabase();
  console.info(`[db-tests] rebuilt "${testDbName}" with ${migrations} migration(s) + seed`);
}
