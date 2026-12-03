import 'server-only';

import { createHash } from 'node:crypto';
import { generatePluginLicenseKey } from './plugin-license-key';

/** Use the same AC-LIC format accepted by the canonical activation endpoint. */
export const generateActivationCode = generatePluginLicenseKey;

/** Validators must use this same canonical form: trimmed, uppercase, hyphens retained. */
export function hashActivationCode(code: string): string {
  const canonical = code.trim().toUpperCase();
  if (!/^AC-LIC(?:(?:-[A-Z0-9]{4}){4}|(?:-[A-Z2-7]{4}){8})$/.test(canonical)) {
    throw new Error('INVALID_ACTIVATION_CODE');
  }
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}
