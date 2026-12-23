/** Who runs this deployment. If you host your own copy, change these: the privacy notice and the terms show them. */
export const OPERATOR = "Cobaltwright";
export const OPERATOR_COUNTRY = "the United States";
export const DEFAULT_CONTACT = "support@cobaltwright.com";

/** Read at request time, so a deployment can set PRIVACY_CONTACT without rebuilding. */
export function contactAddress() {
  return process.env.PRIVACY_CONTACT?.trim() || DEFAULT_CONTACT;
}
