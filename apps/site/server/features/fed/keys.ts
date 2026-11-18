/** Members' ActivityPub signing keys: generated on first use, private halves encrypted at rest (AES-256-GCM, key derived
 * from BETTER_AUTH_SECRET), never sent anywhere. One RSA pair (HTTP signatures) and one Ed25519 pair (object proofs). */
import { exportJwk, generateCryptoKeyPair, importJwk } from "@fedify/fedify";
import { eq } from "drizzle-orm";
import { db } from "../../db/client.js";
import { fedAccounts } from "../../db/schema.js";
import { seal as sealAs, unseal } from "../seal.js";

const seal = (text: string) => sealAs("fed-keys", text);
const open = (sealed: string) => unseal("fed-keys", sealed);

const cache = new Map<string, CryptoKeyPair[]>();
export async function keyPairs(uid: string): Promise<CryptoKeyPair[]> {
  const hit = cache.get(uid);
  if (hit) return hit;
  const [row] = await db().select().from(fedAccounts).where(eq(fedAccounts.userId, uid)).limit(1);
  let pairs: CryptoKeyPair[] | null = null;
  if (row?.keys) {
    try {
      const stored = JSON.parse(open(row.keys)) as { public: JsonWebKey; private: JsonWebKey }[];
      pairs = await Promise.all(stored.map(async (p) => ({ publicKey: await importJwk(p.public, "public"), privateKey: await importJwk(p.private, "private") })));
    } catch { pairs = null; }   // sealed under an earlier secret: new keys (other servers refetch them)
  }
  if (!pairs) {
    pairs = [await generateCryptoKeyPair("RSASSA-PKCS1-v1_5"), await generateCryptoKeyPair("Ed25519")];
    const stored = await Promise.all(pairs.map(async (p) => ({ public: await exportJwk(p.publicKey), private: await exportJwk(p.privateKey) })));
    await db().insert(fedAccounts).values({ userId: uid, keys: seal(JSON.stringify(stored)), createdAt: Math.floor(Date.now() / 1000) })
      .onConflictDoUpdate({ target: fedAccounts.userId, set: { keys: seal(JSON.stringify(stored)) } });
  }
  cache.set(uid, pairs);
  return pairs;
}
