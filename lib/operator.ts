/** Who runs this deployment. If you host your own copy, change these: the privacy notice and the terms show them. */
export const OPERATOR = "Cobaltwright";
export const OPERATOR_COUNTRY = "the United States";
export const DEFAULT_CONTACT = "support@cobaltwright.com";
/** The company that hosts the mailbox behind the contact address. */
export const MAILBOX_HOST = "IONOS";

/** Where the source code of this copy is. */
export const REPO_URL = "https://github.com/CSharpForge/VibeVoice";

/** Read at request time, so a deployment can set PRIVACY_CONTACT without rebuilding. */
export function contactAddress() {
  return process.env.PRIVACY_CONTACT?.trim() || DEFAULT_CONTACT;
}
