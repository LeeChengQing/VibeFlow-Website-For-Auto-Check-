'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createAdminSession, deleteAdminSession, inviteLicenseAdmin, requireLicenseAdmin, verifyAdminPassword } from '@/lib/admin-auth';
import { generateActivationCode, hashActivationCode } from '@/lib/admin-keys';
import { isKeyPlan, type ActionError } from '@/lib/admin-key-options';
import { pricingDatabase } from '@/lib/canonical-commerce';

export async function loginAction(password: string): Promise<ActionError> {
  try {
    if (!await verifyAdminPassword(password)) {
      return { error: 'Incorrect password. Please try again.' };
    }
    await createAdminSession();
  } catch {
    return { error: 'Admin sign-in is unavailable. Please contact the site operator.' };
  }
  // redirect throws a framework control-flow exception; keep it outside catch.
  redirect('/admin');
}

export async function logoutAction(): Promise<void> {
  // Idempotent logout also clears an expired/invalid cookie.
  await deleteAdminSession();
  redirect('/admin');
}

export async function inviteLicenseAdminAction(): Promise<{ ok: true } | ActionError> {
  try {
    await inviteLicenseAdmin();
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return { error: 'Your session has expired. Sign in again.' };
    return { error: 'Could not send the invitation. Check whether the license administrator already accepted it.' };
  }
}

export async function generateKeysAction(plan: string, count: number, password?: string): Promise<string[] | ActionError> {
  try {
    if (!isKeyPlan(plan) || !Number.isInteger(count) || count < 1 || count > 100) {
      return { error: 'Choose a valid plan and a whole number of keys from 1 to 100.' };
    }
    if (plan !== 'extension' && plan !== 'internal_check') return { error: 'Choose Extension or Internal check.' };
    const actor = await requireLicenseAdmin(password);
    const db = pricingDatabase();
    const codes = Array.from({ length: count }, generateActivationCode);
    const { error } = await db.rpc('issue_admin_plugin_licenses', {
      p_key_hashes: codes.map(hashActivationCode),
      p_plan: plan === 'internal_check' ? 'trial' : 'lifetime_license',
      p_actor: actor,
    });
    if (error) return { error: 'Could not create the batch. Please try again.' };
    revalidatePath('/admin');
    return codes;
  } catch (error) {
    const reason = error instanceof Error ? error.message : '';
    if (reason === 'UNAUTHORIZED') return { error: 'Your session has expired. Sign in again before creating keys.' };
    if (reason === 'LICENSE_ADMIN_VERIFICATION_FAILED') return { error: 'Check your license admin account password.' };
    return { error: 'Key provisioning is unavailable. Check the license admin configuration.' };
  }
}
