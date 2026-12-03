import { canonicalUrl } from '@/lib/canonical-commerce';

export const dynamic = 'force-dynamic';

const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
};

export async function GET() {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  const email = process.env.ADMIN_LICENSE_EMAIL?.trim().toLowerCase();
  if (!key || !email) return new Response('License administrator setup is unavailable.', { status: 503, headers });

  const nonce = crypto.randomUUID();
  const endpoint = canonicalUrl();
  const config = JSON.stringify({ key, endpoint }).replaceAll('<', '\\u003c');
  return new Response(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>License admin password</title></head>
<body>
<main>
  <h1>Set your license admin password</h1>
  <p id="status" role="status"></p>
  <form hidden>
    <p><label>New password <input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label></p>
    <p><label>Confirm password <input name="confirm" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label></p>
    <button type="submit">Save password</button>
  </form>
  <p><a href="/admin">Back to admin</a></p>
</main>
<script nonce="${nonce}">
  const { key, endpoint } = ${config};
  const params = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', '/admin/license-setup');
  const status = document.getElementById('status');
  const form = document.querySelector('form');
  const token = params.get('access_token');
  if ((params.get('type') === 'invite' || params.get('type') === 'recovery') && token) form.hidden = false;
  else status.textContent = 'Open the password setup invitation from your email.';

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(form);
    const password = data.get('password');
    if (password !== data.get('confirm')) {
      status.textContent = 'The passwords do not match.';
      return;
    }
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const response = await fetch(endpoint + '/auth/v1/user', {
        method: 'PUT',
        headers: { apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        status.textContent = response.status === 401 || response.status === 403
          ? 'This invitation expired. Request a new invitation in the admin panel.'
          : 'Could not save the password. Try a longer password.';
        return;
      }
      form.reset();
      form.hidden = true;
      status.textContent = 'Password saved. Open Key Inventory in the admin panel to generate or revoke licenses.';
    } catch {
      status.textContent = 'Could not reach the authentication service. Try again.';
    } finally {
      button.disabled = false;
    }
  });
</script>
</body>
</html>`, {
    headers: {
      ...headers,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; connect-src ${endpoint}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    },
  });
}
