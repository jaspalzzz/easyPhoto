/**
 * Shown when a PDF tool is handed an encrypted file: password-protected, or
 * owner-restricted (opens freely but blocks editing). Lossless pdf-lib tools
 * can't decrypt either (they'd emit a broken output). Tools that only read the
 * pages take restricted files and refuse only a password: `passwordOnly`.
 * The password remover this used to link was retired on 24 Nov 2026, so the way
 * on is the visitor's own PDF app: a file saved from its Print screen is open.
 */
export function EncryptedPdfNotice({ passwordOnly = false }: { passwordOnly?: boolean }) {
  return (
    <p className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive">
      {passwordOnly
        ? "This PDF needs a password to open. Open it in your PDF app with the password, choose Print, then Save as PDF."
        : "This PDF is password-protected or has editing restrictions, so it can't be processed here. Open it in your PDF app, choose Print, then Save as PDF."}{" "}
      Then choose that new file here. If it won&apos;t print, ask the sender for an open copy.
    </p>
  );
}
