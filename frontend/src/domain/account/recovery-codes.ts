export const RECOVERY_CODES = 10;
/** From here on the dashboard asks for new codes. */
export const FEW_RECOVERY_CODES = 2;

// Crockford's Base32: no I, L, O or U, which are easily misread.
export const RECOVERY_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** Five random bits per character: 80 bits, far beyond guessing even with a copy of the hashes. */
export const RECOVERY_CODE_LENGTH = 16;

export const formatRecoveryCode = (code: string) => code.match(/.{1,4}/g)?.join("-") ?? "";

/** Accepts the code as people retype it: any case, with or without separators, O for 0 and I or L for 1. */
export const normalizeRecoveryCode = (text: string) =>
  text.toUpperCase().replace(/[^0-9A-Z]/g, "").replaceAll("O", "0").replace(/[IL]/g, "1");
