import { encryptBytes } from "./aes";
import { createFastEncryptor, encodeSigned } from "./paillier";
import type { UnlockedKeys } from "./workspace-keys";
import { extractNumericColumns } from "../csv";

export type EncryptedColumn = { columnIndex: number; name: string; decimals: number; values: string[] };

/** Lets the browser repaint (progress text) between chunks of heavy work. */
const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Encrypts a file entirely in the browser, before upload:
 *  - the bytes with AES-256-GCM,
 *  - the size with Paillier (so the server can total storage without seeing sizes),
 *  - for CSVs, each numeric cell with Paillier (so the server can sum columns).
 * Only the returned values are sent to the server.
 */
export async function encryptForUpload(
  file: File,
  type: "image" | "pdf" | "csv" | "docx",
  keys: UnlockedKeys,
  onProgress: (message: string) => void = () => {},
) {
  const paillierEncrypt = createFastEncryptor(keys.paillierPublicKey, keys.paillierPrivateKey);
  const bytes = await file.arrayBuffer();

  onProgress("Encrypting file…");
  await nextFrame();
  const { iv, ciphertext } = await encryptBytes(keys.aesKey, bytes);
  const encryptedSize = paillierEncrypt(BigInt(file.size));

  let encryptedColumns: EncryptedColumn[] | undefined;
  if (type === "csv") {
    const { columns } = extractNumericColumns(new TextDecoder().decode(bytes));
    const total = columns.reduce((sum, column) => sum + column.values.length, 0);
    let done = 0;
    encryptedColumns = [];
    for (const column of columns) {
      const values: string[] = [];
      for (const value of column.values) {
        values.push(paillierEncrypt(encodeSigned(keys.paillierPublicKey, value)));
        done++;
        if (done % 10 === 0) {
          onProgress(`Encrypting CSV values with Paillier… ${done}/${total}`);
          await nextFrame();
        }
      }
      encryptedColumns.push({ columnIndex: column.index, name: column.name, decimals: column.decimals, values });
    }
  }

  return {
    ciphertext,
    encryption: { iv, mimeType: file.type || "application/octet-stream", encryptedSize },
    encryptedColumns,
  };
}
