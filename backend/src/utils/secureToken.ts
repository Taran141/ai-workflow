import { createHash, randomBytes } from "crypto";

/** A random, URL-safe token with 256 bits of entropy (refresh tokens, reset and verification links). */
export const generateSecureToken = () => randomBytes(32).toString("base64url");

/** Only hashes are stored, so a database leak does not expose usable tokens. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
