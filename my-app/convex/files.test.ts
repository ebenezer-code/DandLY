/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeAll, describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { decrypt, encrypt, generateKeyPair, type PaillierPrivateKey, type PaillierPublicKey } from "../lib/crypto/paillier";

// Every Convex module (including _generated), excluding the tests themselves.
const modules = import.meta.glob(["./**/*.ts", "./**/*.js", "!./**/*.test.ts"]);

const ISSUER = "https://clerk.test";
const ORG = "org_team";

// Small keys keep the tests fast; production uses 2048 bits.
let publicKey: PaillierPublicKey;
let privateKey: PaillierPrivateKey;
beforeAll(() => {
  ({ publicKey, privateKey } = generateKeyPair(512));
});

const encryptedText = { iv: "iv", ciphertext: "ciphertext" };

function keysFor(orgID: string) {
  return {
    orgID,
    salt: "c2FsdA==",
    iterations: 600_000,
    keyCheck: encryptedText,
    paillierPublicKey: publicKey,
    encryptedPaillierPrivateKey: encryptedText,
  };
}

/**
 * Sets up a test database with an org admin, an org member, and an outsider,
 * and returns helpers to act as each of them.
 */
async function setup() {
  const t = convexTest(schema, modules);
  const user = (id: string, orgIds: { orgID: string; role: "admin" | "member" }[]) =>
    t.run((ctx) => ctx.db.insert("users", { tokenIdentifier: `${ISSUER}|${id}`, name: id, orgIds }));

  await user("admin", [{ orgID: ORG, role: "admin" }]);
  await user("member", [{ orgID: ORG, role: "member" }]);
  await user("outsider", []);

  const as = (id: string) => t.withIdentity({ tokenIdentifier: `${ISSUER}|${id}`, subject: id, issuer: ISSUER });
  const storeBlob = () => t.run((ctx) => ctx.storage.store(new Blob(["ciphertext"])));

  /** Uploads an encrypted file of `size` bytes as `id`, returning the new file's id. */
  async function upload(id: string, size: number, extra: Record<string, unknown> = {}) {
    await as(id).mutation(api.files.createFile, {
      name: `file-${size}`,
      orgID: ORG,
      fileId: await storeBlob(),
      type: "pdf",
      encryption: { iv: "iv", mimeType: "application/pdf", encryptedSize: encrypt(publicKey, BigInt(size)) },
      ...extra,
    });
    const files = await as(id).query(api.files.getFiles, { orgID: ORG });
    return files.find((f) => f.name === `file-${size}`)!._id;
  }

  return { t, as, storeBlob, upload };
}

describe("workspace encryption setup", () => {
  it("lets an admin set up encryption once", async () => {
    const { as } = await setup();
    await as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG));

    const workspace = await as("member").query(api.encryption.getWorkspaceKeys, { orgID: ORG });
    expect(workspace?.status).toBe("ready");

    await expect(as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG))).rejects.toThrow(/already set up/);
  });

  it("does not let a member set up encryption", async () => {
    const { as } = await setup();
    expect(await as("member").query(api.encryption.getWorkspaceKeys, { orgID: ORG })).toEqual({ status: "not-set-up", canSetUp: false });
    await expect(as("member").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG))).rejects.toThrow(/Only an admin/);
  });

  it("treats a user's personal space as their own, with admin rights", async () => {
    const { as } = await setup();
    await as("member").mutation(api.encryption.setUpWorkspaceEncryption, keysFor("member"));
    expect((await as("member").query(api.encryption.getWorkspaceKeys, { orgID: "member" }))?.status).toBe("ready");
  });

  it("refuses to receive a passphrase or an unencrypted private key", async () => {
    const { as } = await setup();
    await expect(
      as("admin").mutation(api.encryption.setUpWorkspaceEncryption, { ...keysFor(ORG), passphrase: "secret" } as never),
    ).rejects.toThrow();
    await expect(
      as("admin").mutation(api.encryption.setUpWorkspaceEncryption, {
        ...keysFor(ORG),
        paillierPrivateKey: { p: "1", q: "2" },
      } as never),
    ).rejects.toThrow();
  });

  it("rejects weak key derivation settings", async () => {
    const { as } = await setup();
    await expect(
      as("admin").mutation(api.encryption.setUpWorkspaceEncryption, { ...keysFor(ORG), iterations: 1000 }),
    ).rejects.toThrow(/too weak/);
  });
});

describe("uploads", () => {
  it("are refused until the workspace has encryption set up", async () => {
    const { as, upload } = await setup();
    await expect(upload("admin", 10)).rejects.toThrow(/Set up encryption/);
    await expect(as("admin").mutation(api.files.generateUploadUrl, { orgID: ORG })).resolves.toBeTypeOf("string");
  });

  it("are refused for people outside the workspace", async () => {
    const { as } = await setup();
    await expect(as("outsider").mutation(api.files.generateUploadUrl, { orgID: ORG })).rejects.toThrow(/do not have access/);
  });

  it("hide the workspace's files from outsiders", async () => {
    const { as, upload } = await setup();
    await as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG));
    await upload("member", 10);

    expect(await as("member").query(api.files.getFiles, { orgID: ORG })).toHaveLength(1);
    expect(await as("outsider").query(api.files.getFiles, { orgID: ORG })).toEqual([]);
  });
});

describe("role-based file management", () => {
  it("lets the uploader and admins manage a file, but not other members", async () => {
    const { as, upload } = await setup();
    await as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG));
    const adminFile = await upload("admin", 10);

    const [asMember] = await as("member").query(api.files.getFiles, { orgID: ORG });
    expect(asMember.canManage).toBe(false);
    await expect(as("member").mutation(api.files.deleteFile, { fileId: adminFile })).rejects.toThrow(/uploader or an admin/);

    const memberFile = await upload("member", 20);
    await as("admin").mutation(api.files.deleteFile, { fileId: memberFile }); // admin can manage anyone's file
    expect((await as("member").query(api.files.getFiles, { orgID: ORG, view: "trash" })).map((f) => f._id)).toEqual([memberFile]);
  });

  it("moves files to the trash and restores them", async () => {
    const { as, upload } = await setup();
    await as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG));
    const file = await upload("member", 10);

    await as("member").mutation(api.files.deleteFile, { fileId: file });
    expect(await as("member").query(api.files.getFiles, { orgID: ORG })).toEqual([]);
    expect(await as("member").query(api.files.getFiles, { orgID: ORG, view: "trash" })).toHaveLength(1);

    await as("member").mutation(api.files.restoreFile, { fileId: file });
    expect(await as("member").query(api.files.getFiles, { orgID: ORG })).toHaveLength(1);
  });

  it("deletes a file forever along with its stored bytes, favorites and encrypted columns", async () => {
    const { t, as, upload } = await setup();
    await as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG));
    const file = await upload("admin", 10, {
      type: "csv",
      encryptedColumns: [{ columnIndex: 1, name: "Price", decimals: 2, values: [encrypt(publicKey, 250n)] }],
    });
    await as("member").mutation(api.files.toggleFavorite, { fileId: file });
    const storageId = (await t.run((ctx) => ctx.db.get(file)))!.fileId;

    await as("admin").mutation(api.files.deleteFilePermanently, { fileId: file });

    await t.run(async (ctx) => {
      expect(await ctx.db.get(file)).toBeNull();
      expect(await ctx.db.query("favorites").collect()).toEqual([]);
      expect(await ctx.db.query("encryptedColumns").collect()).toEqual([]);
      expect(await ctx.storage.get(storageId)).toBeNull();
    });
  });
});

describe("favorites", () => {
  it("are per person and toggle on and off", async () => {
    const { as, upload } = await setup();
    await as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG));
    const file = await upload("admin", 10);

    await as("member").mutation(api.files.toggleFavorite, { fileId: file });
    expect(await as("member").query(api.files.getFiles, { orgID: ORG, view: "favorites" })).toHaveLength(1);
    expect(await as("admin").query(api.files.getFiles, { orgID: ORG, view: "favorites" })).toEqual([]);

    await as("member").mutation(api.files.toggleFavorite, { fileId: file });
    expect(await as("member").query(api.files.getFiles, { orgID: ORG, view: "favorites" })).toEqual([]);
  });
});

describe("homomorphic computation on the server", () => {
  it("totals encrypted file sizes without decrypting them", async () => {
    const { as, upload } = await setup();
    await as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG));
    await upload("admin", 1_048_576);
    await upload("member", 2_500);

    const result = await as("member").query(api.encryption.getEncryptedStorageTotal, { orgID: ORG });
    expect(result?.fileCount).toBe(2);
    expect(decrypt(publicKey, privateKey, result!.encryptedTotal)).toBe(1_051_076n);
  });

  it("sums encrypted CSV columns, across storage chunks", async () => {
    const { as, upload } = await setup();
    await as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG));
    // 250 values: more than one 200-value chunk.
    const quantities = Array.from({ length: 250 }, (_, i) => BigInt(i + 1));
    const file = await upload("admin", 10, {
      type: "csv",
      encryptedColumns: [
        { columnIndex: 1, name: "Price", decimals: 2, values: [250n, 1299n].map((v) => encrypt(publicKey, v)) },
        { columnIndex: 2, name: "Qty", decimals: 0, values: quantities.map((v) => encrypt(publicKey, v)) },
      ],
    });

    const columns = await as("member").query(api.encryption.getEncryptedColumnTotals, { fileId: file });
    expect(columns?.map((c) => [c.name, c.count, decrypt(publicKey, privateKey, c.encryptedSum)])).toEqual([
      ["Price", 2, 1549n],
      ["Qty", 250, 31375n],
    ]);
  });

  it("refuses more than 500 encrypted cells per file", async () => {
    const { as, upload } = await setup();
    await as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG));
    const values = Array.from({ length: 501 }, () => "1");
    await expect(
      upload("admin", 10, { type: "csv", encryptedColumns: [{ columnIndex: 0, name: "A", decimals: 0, values }] }),
    ).rejects.toThrow(/At most 500/);
  });

  it("returns nothing to outsiders", async () => {
    const { as } = await setup();
    await as("admin").mutation(api.encryption.setUpWorkspaceEncryption, keysFor(ORG));
    expect(await as("outsider").query(api.encryption.getEncryptedStorageTotal, { orgID: ORG })).toBeNull();
  });
});
