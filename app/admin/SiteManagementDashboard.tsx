'use client';

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutDashboard, Tags, Package, BookOpen, FileText, ShoppingBag, KeyRound, History, Settings, Search, ArrowUpRight, ChevronRight, Check, Workflow } from 'lucide-react';
import { DEFAULT_SITE_CONFIG, offerIsActive, packagePrice, validateSiteConfig, type SiteActionResult, type SiteConfig, type SiteManagementData } from '@/lib/site-config';
import { completeSiteUploadAction, prepareSiteUploadAction, publishSiteAction, restoreSiteAction, saveSiteDraftAction, uploadSiteAssetAction } from './site-actions';
import { logoutAction } from './actions';
import { EditorPanel, SiteConfigEditor, TextField, type EditorSection } from './SiteConfigEditor';
import { glassPanel, primaryButton, secondaryButton } from './admin-ui';

const sections = ['Overview', 'Pricing & Offers', 'Packages', 'Guides', 'Content', 'Orders & Support', 'Key Inventory', 'History', 'Site Settings'] as const;
type Section = typeof sections[number];
const sectionIcons = [LayoutDashboard, Tags, Package, BookOpen, FileText, ShoppingBag, KeyRound, History, Settings] as const;
type Guard = { message: string; proceed: () => void };
const unavailableManagement: SiteManagementData = { draft: DEFAULT_SITE_CONFIG, published: DEFAULT_SITE_CONFIG, version: 0, history: [], activity: [], local: false };
const stringify = (value: SiteConfig) => JSON.stringify(value, (_, item: unknown) => typeof item === 'number' && !Number.isFinite(item) ? 'INVALID_NUMBER' : item);
const rm = (amount: number) => new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR' }).format(amount / 100);
const date = (value: string) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(value));
const sectionDescription: Record<Section, string> = {
  Overview: 'Your storefront and operations at a glance.', 'Pricing & Offers': 'Set prices and schedule promotional offers.', Packages: 'Shape the packages customers see and buy.', Guides: 'Keep installation and setup instructions current.', Content: 'Write the storefront in English and Chinese.', 'Orders & Support': 'Manage customer orders and support requests.', 'Key Inventory': 'Provision and track activation keys.', History: 'Review publications and restore a previous version to draft.', 'Site Settings': 'Manage availability, contact details and release delivery.',
};

function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => { dialog?.close(); }; }, []);
  return <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); close(); }} className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-lg rounded-2xl border border-white/15 bg-[#111719] p-6 text-white shadow-2xl backdrop:bg-black/75 sm:p-8"><div className="mb-5 flex items-start justify-between gap-4"><h2 className="text-xl font-semibold tracking-tight">{title}</h2><button type="button" className="min-h-8 px-2 text-xs text-white/60 hover:text-white" onClick={close}>Close</button></div>{children}</dialog>;
}

export function SiteManagementDashboard({ management: suppliedManagement, children, operations, overview }: { management: SiteManagementData | null; children: ReactNode; operations: ReactNode; overview?: ReactNode }) {
  const router = useRouter();
  const [retainedManagement, setRetainedManagement] = useState(suppliedManagement);
  const management = suppliedManagement ?? retainedManagement ?? unavailableManagement;
  const settingsAvailable = suppliedManagement !== null;
  const [section, setSelectedSection] = useState<Section>('Overview');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchResults = sections.filter(name => `${name} ${sectionDescription[name]}`.toLowerCase().includes(searchQuery.trim().toLowerCase()));
  useEffect(() => { const shortcut = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.repeat) { event.preventDefault(); if (!document.querySelector('dialog[open]')) { setSearchQuery(''); setSearchOpen(true); } } }; window.addEventListener('keydown', shortcut); return () => window.removeEventListener('keydown', shortcut); }, []);
  const [config, setConfig] = useState(management.draft);
  const [baseline, setBaseline] = useState(stringify(management.draft));
  const [version, setVersion] = useState(management.version);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [guard, setGuard] = useState<Guard | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishNote, setPublishNote] = useState('');
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const dirty = stringify(config) !== baseline;
  const dirtyRef = useRef(dirty);
  const versionRef = useRef(version);
  dirtyRef.current = dirty;
  versionRef.current = version;
  const savedChanges = baseline !== stringify(management.published);
  const busy = pending || uploading;

  useEffect(() => { if (suppliedManagement) setRetainedManagement(suppliedManagement); }, [suppliedManagement]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (['plan', 'status', 'page'].some(key => params.has(key))) { setSelectedSection('Key Inventory'); return; }
    try { const saved = sessionStorage.getItem('auto-check:admin-section'); if (sections.includes(saved as Section)) setSelectedSection(saved as Section); } catch { /* Section navigation works when storage is disabled. */ }
  }, []);
  function setSection(next: Section) {
    setSelectedSection(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
    try { sessionStorage.setItem('auto-check:admin-section', next); } catch { /* Section navigation works when storage is disabled. */ }
  }

  useEffect(() => {
    if (management.version < versionRef.current) return;
    if (dirtyRef.current) { if (management.version !== versionRef.current) setError('A newer draft was saved in another session. Your edits are preserved. Reload the saved draft before applying changes again.'); return; }
    setConfig(management.draft); setBaseline(stringify(management.draft)); setVersion(management.version);
  }, [management]);
  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => { if (!dirtyRef.current) return; event.preventDefault(); event.returnValue = ''; };
    const click = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest('a');
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const href = anchor.href;
      if (!href || href.startsWith('mailto:')) return;
      const destination = new URL(href);
      if (destination.origin === location.origin && destination.pathname === location.pathname && destination.search === location.search && destination.hash) return;
      event.preventDefault(); event.stopPropagation();
      setGuard({ message: 'You have unsaved changes. Save the draft before leaving this page, or discard your edits.', proceed: () => { window.location.assign(href); } });
    };
    window.addEventListener('beforeunload', unload); document.addEventListener('click', click, true);
    return () => { window.removeEventListener('beforeunload', unload); document.removeEventListener('click', click, true); };
  }, [dirty]);

  function change(next: SiteConfig) { setConfig(next); setMessage(''); }
  function request(proceed: () => void, message = 'You have unsaved changes. Save your draft before switching sections, or discard your edits.') {
    if (busy) return;
    if (dirty) setGuard({ message, proceed }); else proceed();
  }
  function showError(result: SiteActionResult) {
    if ('error' in result) { setError(result.error); return true; }
    return false;
  }
  function save(after?: () => void) {
    if (!settingsAvailable) { setError('Site settings are unavailable. Retry loading settings before saving.'); return; }
    setError(''); setMessage('');
    const snapshot = config;
    try { validateSiteConfig(snapshot); } catch { setError('The draft has invalid fields. Use positive MYR prices with up to two decimals; promotional prices must not exceed regular prices. Include both package names, a valid start/end window, and valid HTTPS URLs or site paths.'); return; }
    startTransition(async () => {
      try {
        const result = await saveSiteDraftAction(snapshot, version);
        if (showError(result)) return;
        if ('ok' in result) { setBaseline(stringify(snapshot)); setVersion(result.version ?? version + 1); dirtyRef.current = false; versionRef.current = result.version ?? version + 1; setMessage('Draft saved. The live website is unchanged.'); setGuard(null); router.refresh(); after?.(); }
      } catch { setError('The save was interrupted. Your edits are still here. Reload the saved draft to check its state before retrying.'); }
    });
  }
  function upload(file: File, kind: 'guide' | 'release', apply: (asset: { assetId: string; src?: string }) => void) {
    if (!settingsAvailable) { setError('Site settings are unavailable. Retry loading settings before uploading.'); return; }
    setError(''); setMessage('');
    const validType = kind === 'guide' ? ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || (!file.type && /\.(png|jpe?g|webp)$/i.test(file.name)) : /\.zip$/i.test(file.name);
    if (!validType || file.size < 1 || file.size > (kind === 'guide' ? 5 : 20) * 1024 * 1024) { setError(kind === 'guide' ? 'Choose a PNG, JPEG or WebP image up to 5 MB.' : 'Choose a ZIP release up to 20 MB.'); return; }
    setUploading(true);
    startTransition(async () => {
      try {
        let result: SiteActionResult;
        if (management.local) {
          const form = new FormData(); form.set('file', file); form.set('kind', kind);
          result = await uploadSiteAssetAction(form);
        } else {
          const prepared = await prepareSiteUploadAction(kind, file.type, file.size, file.name);
          if (showError(prepared)) return;
          if (!('ok' in prepared) || !prepared.uploadId || !prepared.uploadUrl) { setError('Could not prepare the private upload. Try again.'); return; }
          const response = await fetch(prepared.uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': prepared.uploadMime || file.type }, credentials: 'omit' });
          if (!response.ok) { setError('The private upload failed. Try uploading the file again.'); return; }
          result = await completeSiteUploadAction(prepared.uploadId);
        }
        if (showError(result)) return;
        if ('ok' in result && result.assetId) { apply({ assetId: result.assetId, src: result.src }); setMessage('Upload complete. Save the draft and publish to apply it.'); }
        else setError('The upload did not return an asset. Try again.');
      } catch { setError('Upload failed. Check the file type and size, then try again.'); } finally { setUploading(false); }
    });
  }
  function signOut() {
    request(() => { startTransition(async () => { await logoutAction(); }); }, 'You have unsaved changes. Save the draft before signing out, or discard your edits.');
  }
  function publish() {
    if (!settingsAvailable) { setError('Site settings are unavailable. Retry loading settings before publishing.'); return; }
    setError(''); setMessage('');
    startTransition(async () => {
      try { const result = await publishSiteAction(version, publishNote); if (showError(result)) return; if ('ok' in result) { setVersion(result.version ?? version + 1); versionRef.current = result.version ?? version + 1; setMessage('Published. The live website now uses this configuration.'); setPublishOpen(false); setPublishNote(''); router.refresh(); } }
      catch { setError('Publication was interrupted. Refresh to check the live version before retrying.'); }
    });
  }
  function restore(id: string) {
    if (!settingsAvailable) { setError('Site settings are unavailable. Retry loading settings before restoring.'); return; }
    setError(''); setMessage('');
    startTransition(async () => {
      try { const result = await restoreSiteAction(id, version); if (showError(result)) return; if ('ok' in result) { const entry = management.history.find(v => v.id === id); if (entry) { setConfig(entry.config); setBaseline(stringify(entry.config)); } setVersion(result.version ?? version + 1); versionRef.current = result.version ?? version + 1; setRestoreId(null); setMessage('Version restored to draft. Preview it before publishing.'); router.refresh(); } }
      catch { setError('Restore was interrupted. Refresh to check the saved draft before retrying.'); }
    });
  }
  function discard() { setConfig(management.draft); setBaseline(stringify(management.draft)); setVersion(management.version); dirtyRef.current = false; versionRef.current = management.version; setError(''); }

  return <div className="ac-admin-shell text-white">
    <a href="#management-content" className="sr-only focus:not-sr-only focus:mb-4 focus:block focus:text-cyan-200">Skip to dashboard content</a>
    <div className="ac-layout">
      <header className="ac-topbar">
        <button type="button" className="ac-brand" onClick={() => request(() => setSection('Overview'))} aria-label="Auto-Check overview"><img src="/files/logo.png" alt="" width="32" height="32" /><span><strong>Auto-Check</strong><small>by VibeFlow · Admin</small></span></button>
        <button type="button" className="ac-search" onClick={() => { setSearchQuery(''); setSearchOpen(true); }}><Search size={16} aria-hidden="true" /><span>Search sections…</span><kbd>Ctrl K</kbd></button>
        <span className="ac-workspace"><span aria-hidden="true" />{!settingsAvailable && !retainedManagement ? 'Unavailable' : management.local ? 'Local preview' : 'Production workspace'}</span>
        <button type="button" disabled={busy} onClick={signOut} className={secondaryButton}>Sign out</button>
      </header>
      <aside className="ac-rail"><nav aria-label="Site management sections">{sections.map((name, i) => { const Icon = sectionIcons[i]; return <button key={name} type="button" aria-label={name} title={name} aria-current={section === name ? 'page' : undefined} disabled={busy} onClick={() => { if (name !== section) request(() => setSection(name)); }}><Icon size={20} aria-hidden="true" /><span>{name}</span></button>; })}</nav><a href="/" target="_blank" rel="noopener noreferrer" aria-label="Open live website" title="Open live website"><ArrowUpRight size={18} aria-hidden="true" /><span>Live site</span></a></aside>
      <div className="ac-main min-w-0">
        <header className="ac-page-head">
          <div className="min-w-0"><div className="ac-eyebrow">SITE MANAGEMENT <span>· v{version}</span></div><h1>{section}</h1><p>{sectionDescription[section]}</p></div>
          <div className="ac-head-actions"><button type="button" onClick={() => save()} disabled={busy || !settingsAvailable || !dirty} className={secondaryButton}>{pending && !uploading ? 'Working…' : 'Save draft'}</button><a href="/admin/preview" target="_blank" rel="noopener noreferrer" className={secondaryButton} title="Preview the last saved draft">Preview draft ↗</a><button type="button" onClick={() => { setError(''); setPublishOpen(true); }} disabled={busy || !settingsAvailable || dirty || !savedChanges} className={primaryButton}>Publish changes</button></div>
          <div className="ac-draft-status"><span className={dirty ? 'text-amber-200' : savedChanges ? 'text-cyan-200' : 'text-white/60'}>{dirty ? 'Unsaved edits' : savedChanges ? 'Saved draft · unpublished changes' : 'Draft matches live website'}</span><span>Preview shows the saved draft.{dirty ? ' Save before publishing.' : ''}</span><a href="/" target="_blank" rel="noopener noreferrer">View live ↗</a></div>
        </header>
        <div id="management-content" className="ac-content min-w-0">
          {!settingsAvailable && <div role="alert" className="mb-6 rounded-xl border border-amber-200/20 bg-amber-200/5 p-4"><p className="text-sm leading-6 text-amber-100">Site settings could not be loaded. {retainedManagement ? 'The last loaded draft remains visible.' : 'The editor shows default settings until loading recovers.'} Saving, publishing, restoring and uploads are disabled. Key inventory and operations remain accessible.</p><button type="button" disabled={busy} onClick={() => router.refresh()} className={`${secondaryButton} mt-3`}>Retry loading settings</button></div>}
          {error && <div role="alert" className="mb-6 rounded-xl border border-rose-300/20 bg-rose-300/5 p-4"><p className="text-sm leading-6 text-rose-200">{error}</p><button type="button" className="mt-3 text-xs text-white/75 underline underline-offset-4" disabled={busy} onClick={() => request(() => { discard(); router.refresh(); }, 'Reloading the saved draft will discard your unsaved changes. Save them first, or discard them to reload.')}>Reload saved draft</button></div>}
          {message && <p role="status" className="mb-6 rounded-xl border border-cyan-300/15 bg-cyan-300/5 p-4 text-sm leading-6 text-cyan-100">{message}</p>}
          {uploading && <p role="status" className="mb-5 text-sm text-cyan-200">Uploading file…</p>}
          {section === 'Overview' && <div className="ac-overview">
            <section className="ac-card ac-command">
              <div className="ac-card-heading"><div><div className="ac-eyebrow">CONTROL CENTER</div><h2>Publication workflow</h2><p>Manage the storefront from draft to live.</p></div><Workflow size={22} aria-hidden="true" /></div>
              <div className="ac-flow">
                {([{ name: 'Edit draft', detail: dirty ? 'Unsaved edits' : 'Draft loaded', target: 'Content' }, { name: 'Review pricing', detail: 'Packages & offers', target: 'Pricing & Offers' }, { name: 'Review history', detail: 'Published versions', target: 'History' }] as const).map((step, i) => <button type="button" key={step.name} onClick={() => request(() => setSection(step.target))} disabled={busy}><span className="ac-step-num">{String(i + 1).padStart(2,'0')}</span><strong>{step.name}</strong><small>{step.detail}</small><ChevronRight size={15} aria-hidden="true" /></button>)}
              </div>
              <div className="ac-workflow-note"><Check size={15} aria-hidden="true" /><span>Changes stay in draft until you publish. Preview shows the last saved draft.</span></div>
              <div className="ac-shortcuts">{(['Packages', 'Guides', 'Site Settings'] as const).map(name => <button key={name} type="button" disabled={busy} onClick={() => request(() => setSection(name))}>{name}<ArrowUpRight size={13} aria-hidden="true" /></button>)}</div>
            </section>
            <section className="ac-card ac-summary"><div className="ac-card-heading"><h2>Storefront overview</h2><span className="ac-eyebrow">DRAFT</span></div><div className="ac-metrics">{([
              ['Packages visible', settingsAvailable ? `${config.packages.filter(p => p.visible).length} / ${config.packages.length}` : '—', 'Packages'],
              ['Guides visible', settingsAvailable ? String(config.guides.filter(g => g.visible).length) : '—', 'Guides'],
              ['Offer status', settingsAvailable ? (offerIsActive(config) ? 'Active' : config.offer.enabled && Date.parse(config.offer.startsAt) > Date.now() ? 'Scheduled' : 'Inactive') : '—', 'Pricing & Offers'],
              ['Checkout', settingsAvailable ? (config.settings.maintenance ? 'Maintenance' : config.settings.checkoutEnabled ? 'Enabled' : 'Disabled') : '—', 'Site Settings'],
            ] as const).map(([label, value, target]) => <button type="button" key={label} disabled={busy} onClick={() => request(() => setSection(target))}><span>{label}</span><strong>{value}</strong><ArrowUpRight size={13} aria-hidden="true" /></button>)}</div></section>
            <section className="ac-card ac-commerce"><div className="ac-card-heading"><h2>Orders &amp; key inventory</h2><button type="button" disabled={busy} onClick={() => request(() => setSection('Orders & Support'))}>Manage orders <ArrowUpRight size={13} aria-hidden="true" /></button></div><div className="ac-overview-slot">{overview}</div><button className="ac-inline-link" type="button" disabled={busy} onClick={() => request(() => setSection('Key Inventory'))}>Open key inventory <ArrowUpRight size={13} aria-hidden="true" /></button></section>
            <section className="ac-card ac-pricing"><div className="ac-card-heading"><h2>Draft package prices</h2><button type="button" disabled={busy} onClick={() => request(() => setSection('Pricing & Offers'))}>Edit pricing <ArrowUpRight size={13} aria-hidden="true" /></button></div><div className="ac-price-list">{settingsAvailable ? config.packages.slice().sort((a, b) => a.order - b.order).map(p => <button key={p.id} type="button" disabled={busy} onClick={() => request(() => setSection('Packages'))}><span><strong>{p.name.en}</strong><small>{!p.visible ? 'Hidden' : !p.enabled ? 'Purchasing disabled' : 'Visible · purchasing enabled'}</small></span><span className="ac-price">{rm(packagePrice(config, p.id))}</span></button>) : <p>Draft prices unavailable.</p>}</div><small className="ac-muted">Customers use the published configuration.</small></section>
            <section className="ac-card ac-activity"><div className="ac-card-heading"><h2>Recent activity</h2><button type="button" disabled={busy} onClick={() => request(() => setSection('History'))}>View history <ArrowUpRight size={13} aria-hidden="true" /></button></div>{!settingsAvailable ? <p className="ac-muted">Activity unavailable.</p> : management.activity.length === 0 ? <p className="ac-muted">No activity recorded yet.</p> : <ol>{management.activity.slice(0, 3).map(entry => <li key={entry.id}><span className="ac-event-dot" /><div><strong>{entry.action.replaceAll('_', ' ')}</strong><time>{date(entry.createdAt)}</time></div></li>)}</ol>}</section>
          </div>}
          {/* Keep inventory mounted so one-time plaintext keys survive saves and section changes. */}
          <div hidden={section !== 'Key Inventory'} className="min-w-0 [&>section]:my-0 [&>section]:border-0 [&>section]:p-0">{children}</div>
          <div hidden={section !== 'Orders & Support'} className="min-w-0">{operations}</div>
          {(['Pricing & Offers', 'Packages', 'Guides', 'Content', 'Site Settings'] as string[]).includes(section) && <form onSubmit={e => { e.preventDefault(); if (!busy && dirty) save(); }}><fieldset disabled={busy || !settingsAvailable} className="min-w-0"><legend className="sr-only">{section} draft editor</legend><SiteConfigEditor section={section as EditorSection} config={config} onChange={change} upload={upload} uploading={uploading || !settingsAvailable} /></fieldset></form>}
          {section === 'History' && <div className="grid gap-6"><EditorPanel title="Published versions" description="Restoring creates a new draft. The current live website stays unchanged until you publish.">{management.history.length === 0 ? <p className="py-5 text-sm text-white/50">No publications yet. Your first publication will appear here.</p> : <div className="divide-y divide-white/10">{management.history.map(entry => <article key={entry.id} className="flex flex-wrap items-center justify-between gap-4 py-5"><div className="min-w-0"><p className="text-sm font-medium">Version {entry.version}<span className="ml-3 text-xs font-normal text-white/45">{date(entry.createdAt)} MYT</span></p><p className="mt-2! whitespace-pre-wrap break-words text-sm leading-6 text-white/55">{entry.note || 'Published without a note'}</p></div><button type="button" disabled={busy || !settingsAvailable} className={secondaryButton} onClick={() => request(() => setRestoreId(entry.id), 'Restoring this version will replace the draft. Save your current edits first, or discard them to continue.')}>Restore to draft</button></article>)}</div>}</EditorPanel><EditorPanel title="Activity log" description="Recent administrative changes, newest first.">{management.activity.length === 0 ? <p className="text-sm text-white/50">No activity recorded yet.</p> : <ol className="divide-y divide-white/10">{management.activity.map(entry => <li key={entry.id} className="grid gap-2 py-4 sm:grid-cols-[150px_minmax(0,1fr)]"><time className="font-mono text-[11px] leading-6 text-white/40">{date(entry.createdAt)}</time><div><p className="text-sm font-medium">{entry.action.replaceAll('_', ' ')}</p><p className="mt-1! break-words text-sm leading-6 text-white/50">{entry.detail}</p></div></li>)}</ol>}</EditorPanel></div>}
        </div>
      </div>
    </div>
    {searchOpen && <Modal title="Search management sections" close={() => setSearchOpen(false)}><input autoFocus className="ac-search-input" aria-label="Search sections" placeholder="Orders, pricing, inventory…" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && searchResults[0]) { e.preventDefault(); const target = searchResults[0]; setSearchOpen(false); request(() => setSection(target)); } }} /><div className="ac-search-results">{searchResults.length ? searchResults.map(name => <button type="button" key={name} disabled={busy} onClick={() => { setSearchOpen(false); request(() => setSection(name)); }}><strong>{name}</strong><small>{sectionDescription[name]}</small></button>) : <p>No matching sections.</p>}</div></Modal>}
    {guard && <Modal title="Unsaved changes" close={() => { if (!busy) setGuard(null); }}><p className="text-sm leading-7 text-white/65">{guard.message}</p>{error && <p role="alert" className="mt-4! text-sm leading-6 text-rose-200">{error}</p>}<div className="mt-6 flex flex-wrap gap-3"><button type="button" disabled={busy || !settingsAvailable} className={primaryButton} onClick={() => save(guard.proceed)}>{pending ? 'Saving…' : 'Save and continue'}</button><button type="button" disabled={busy} className={secondaryButton} onClick={() => { const proceed = guard.proceed; discard(); setGuard(null); proceed(); }}>Discard and continue</button><button type="button" disabled={busy} className={secondaryButton} onClick={() => setGuard(null)}>Keep editing</button></div></Modal>}
    {publishOpen && <Modal title="Publish saved draft" close={() => { if (!busy) setPublishOpen(false); }}><p className="mb-5! text-sm leading-7 text-white/65">This applies the saved draft to the live website, including prices, checkout availability and uploaded assets.</p><TextField label="Publication note" value={publishNote} onChange={setPublishNote} multiline hint="Optional. Describe this change for the history log." />{error && <p role="alert" className="mt-4! text-sm text-rose-200">{error}</p>}<div className="mt-6 flex gap-3"><button type="button" className={primaryButton} disabled={busy || !settingsAvailable || dirty} onClick={publish}>{pending ? 'Publishing…' : 'Publish now'}</button><button type="button" className={secondaryButton} disabled={busy} onClick={() => setPublishOpen(false)}>Cancel</button></div></Modal>}
    {restoreId && <Modal title="Restore publication to draft" close={() => { if (!busy) setRestoreId(null); }}><p className="text-sm leading-7 text-white/65">Replace the saved draft with version {management.history.find(v => v.id === restoreId)?.version}. Preview the restored draft before publishing.</p>{error && <p role="alert" className="mt-4! text-sm text-rose-200">{error}</p>}<div className="mt-6 flex gap-3"><button type="button" className={primaryButton} disabled={busy || !settingsAvailable} onClick={() => restore(restoreId)}>{pending ? 'Restoring…' : 'Restore to draft'}</button><button type="button" className={secondaryButton} disabled={busy} onClick={() => setRestoreId(null)}>Cancel</button></div></Modal>}
    <style>{`
body:has(.ac-admin-shell) .site-header,body:has(.ac-admin-shell) .site-footer{display:none!important}
body:has(.ac-admin-shell) #main{padding:0!important;min-height:100dvh!important;max-width:none!important;width:100%!important;margin:0!important}
.ac-admin-shell{--ac-ink:#e9f7f4;--ac-muted:#a1b9b5;--ac-accent:#39e7d7;min-height:100dvh;color:var(--ac-ink);font-size:13px;line-height:1.4;background:radial-gradient(ellipse at 12% 6%,#22594b45,transparent 44%),radial-gradient(ellipse at 84% 84%,#173f3855,transparent 42%),linear-gradient(118deg,#090c0e 20%,#162a29 48%,#0b1415 60%,#080b0c 84%);padding:clamp(10px,1.2vw,22px);padding-bottom:max(12px,env(safe-area-inset-bottom));}
.ac-admin-shell *{min-width:0}
.ac-layout{max-width:2200px;margin:auto;display:grid;grid-template-columns:52px minmax(0,1fr);grid-template-rows:auto 1fr;gap:12px;align-items:start}
.ac-topbar{grid-column:1/-1;display:flex;align-items:center;gap:14px;min-height:43px;flex-wrap:wrap}
.ac-admin-shell button:focus-visible,.ac-admin-shell a:focus-visible{outline:2px solid var(--ac-accent)!important;outline-offset:3px}
.ac-brand,.ac-search,.ac-rail button,.ac-rail a,.ac-card button,.ac-search-results button{font:inherit!important;text-transform:none!important;letter-spacing:normal!important;cursor:pointer;box-shadow:none!important}
.ac-brand{display:flex!important;gap:9px;align-items:center;text-align:left;padding:0!important;background:none!important;border:0!important;min-width:max-content!important}
.ac-brand img{border-radius:9px;object-fit:contain}.ac-brand strong{display:block;color:var(--ac-ink);font-size:16px;line-height:1.2}.ac-brand small{display:block;color:var(--ac-muted);font-size:10px}
.ac-search{display:flex!important;align-items:center;gap:9px;flex:1 1 170px;max-width:400px;padding:9px 12px!important;border:1px solid #95d7ce25!important;background:#152624b3!important;color:#bcd6d2!important;border-radius:10px!important;text-align:left}.ac-search kbd{margin-left:auto;font-size:10px;color:#a1b9b5;border:1px solid #ffffff20;padding:2px 4px;border-radius:4px}
.ac-workspace{margin-left:auto;color:var(--ac-muted);font-size:11px;display:flex;align-items:center;gap:6px}.ac-workspace>span{width:7px;height:7px;border-radius:50%;background:#6b9790}
.ac-rail{position:sticky;top:12px;display:grid;gap:6px;padding:6px;border:1px solid #9bded327;border-radius:15px;background:linear-gradient(135deg,#1e3431c9,#111919e8);box-shadow:0 8px 28px #0005;backdrop-filter:blur(18px);z-index:2}.ac-rail nav{display:grid;gap:5px}
.ac-rail button,.ac-rail a{display:flex!important;align-items:center;justify-content:center;position:relative;min-height:38px!important;width:100%;padding:6px!important;border:1px solid transparent!important;background:transparent!important;color:#a5c4bf!important;border-radius:9px!important;text-decoration:none!important}
.ac-rail button[aria-current=page]{color:#0d302a!important;background:linear-gradient(145deg,#b4f5e8,#43d6c1)!important;border-color:#93e5d6!important}.ac-rail button:hover:not([aria-current=page]),.ac-rail a:hover{background:#29514b!important;color:#fff!important}
.ac-rail button span,.ac-rail a span{display:none;position:absolute;left:calc(100% + 8px);padding:6px 9px;background:#203e39;border:1px solid #78b9ac50;border-radius:7px;white-space:nowrap;color:#e9f7f4;z-index:10}.ac-rail button:hover span,.ac-rail button:focus-visible span,.ac-rail a:hover span,.ac-rail a:focus-visible span{display:block}
.ac-page-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px 16px;margin-bottom:10px}.ac-eyebrow{font-size:10px;letter-spacing:.13em;color:#9cc5bd;font-weight:650}.ac-eyebrow span{letter-spacing:normal;color:var(--ac-muted)}.ac-page-head h1{font-size:clamp(22px,2vw,32px);line-height:1.12;letter-spacing:-.035em;margin:3px 0!important;color:var(--ac-ink)}.ac-page-head p{margin:0!important;color:var(--ac-muted);font-size:12px}.ac-head-actions{display:flex;gap:6px;flex-wrap:wrap}.ac-head-actions>* ,.ac-topbar>button:last-child{min-height:34px!important;padding:7px 11px!important;font-size:12px!important}
.ac-draft-status{width:100%;display:flex;flex-wrap:wrap;gap:5px 16px;color:var(--ac-muted);font-size:11px;padding:5px 0;border-bottom:1px solid #c1eee51a}.ac-draft-status a{margin-left:auto;color:var(--ac-accent)}
.ac-overview{display:grid;gap:10px;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,.9fr);grid-template-areas:"command command summary" "commerce pricing activity";align-items:stretch}
.ac-card{position:relative;padding:12px;border-radius:13px;border:1px solid #a6ddd52a;background:linear-gradient(150deg,#27433f70,#111b1ddc 46%,#101617d9);box-shadow:inset 0 1px 0 #d7f8f51a,0 5px 15px #0003;overflow-wrap:anywhere}
.ac-command{grid-area:command;background:radial-gradient(ellipse at 80% 5%,#48b8a229,transparent 54%),linear-gradient(120deg,#132522,#203b365e 48%,#0f1919);display:flex;flex-direction:column;gap:11px}
.ac-summary{grid-area:summary}.ac-commerce{grid-area:commerce}.ac-pricing{grid-area:pricing}.ac-activity{grid-area:activity}
.ac-card-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:9px}.ac-card-heading h2{font-size:14px;font-weight:650;letter-spacing:-.02em;margin:0!important}.ac-command h2{font-size:20px;margin-top:4px!important}.ac-card-heading p{font-size:11px;color:var(--ac-muted);margin:3px 0 0!important}.ac-card-heading svg{flex:none;color:#8ce2d3}
.ac-card-heading button,.ac-inline-link{display:inline-flex!important;align-items:center;gap:4px;color:#a6e9dd!important;background:transparent!important;border:0!important;padding:3px!important;font-size:11px!important;text-align:left!important}
.ac-flow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.ac-flow button,.ac-metrics button{display:flex!important;flex-direction:column;align-items:flex-start;text-align:left!important;gap:4px;position:relative;padding:10px!important;border:1px solid #aadfd02a!important;background:linear-gradient(140deg,#22443e90,#102322c9)!important;border-radius:10px!important;color:var(--ac-ink)!important}
.ac-flow button>svg,.ac-metrics button>svg{position:absolute;top:10px;right:8px;color:#83c9be}.ac-step-num{font-size:10px;color:var(--ac-accent);letter-spacing:.12em}.ac-flow strong{font-size:13px}.ac-flow small,.ac-muted{font-size:11px;color:var(--ac-muted)}.ac-workflow-note{display:flex;align-items:center;gap:6px;color:var(--ac-muted);font-size:11px}.ac-workflow-note svg{flex:none;color:var(--ac-accent)}
.ac-shortcuts{display:flex;gap:6px;flex-wrap:wrap}.ac-shortcuts button{display:flex!important;gap:6px;align-items:center;padding:5px 8px!important;border-radius:7px!important;border:1px solid #a5d4ca22!important;background:#102624!important;color:#c1e5de!important;font-size:11px!important}
.ac-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.ac-metrics button{padding:9px!important;min-height:64px}.ac-metrics button>span{font-size:10px;color:var(--ac-muted);padding-right:12px}.ac-metrics strong{font-size:clamp(14px,1.25vw,19px);line-height:1.2;overflow-wrap:anywhere}
.ac-price-list{display:grid;gap:3px}.ac-price-list button{display:flex!important;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:6px 0!important;background:transparent!important;border:0!important;border-bottom:1px solid #d3f3ed14!important;text-align:left!important;color:var(--ac-ink)!important}.ac-price-list strong,.ac-activity li strong{display:block;font-size:11px;font-weight:600}.ac-price-list small,.ac-activity time{display:block;font-size:10px;color:var(--ac-muted);margin-top:2px}.ac-price{font-size:13px;font-variant-numeric:tabular-nums;color:#b1eee2;flex:none}
.ac-overview-slot{display:grid;gap:5px}.ac-overview-slot>div{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:5px!important}.ac-overview-slot>div>div{padding:6px!important;border-radius:8px!important}.ac-overview-slot>div>div>p:first-child{font-size:10px!important}.ac-overview-slot>div>div>p:last-child{font-size:15px!important;margin-top:2px!important;line-height:1.2!important}.ac-overview-slot>p{padding:6px!important;font-size:11px!important;margin:0!important}.ac-activity ol{list-style:none;padding:0;margin:0;display:grid;gap:8px}.ac-activity li{display:flex;align-items:flex-start;gap:7px}.ac-event-dot{width:6px;height:6px;background:#4ed9c7;border-radius:50%;flex:none;margin-top:5px}
.ac-card button:hover:not(:disabled){border-color:#8fe1d58c!important;color:#e9fffb!important;filter:brightness(1.13)}.ac-admin-shell button:disabled{cursor:not-allowed;opacity:.45}
.ac-search-input{width:100%;padding:10px;border:1px solid #95d7ce44;border-radius:9px;background:#101d1d;color:white}.ac-search-results{max-height:55dvh;overflow-y:auto;display:grid;gap:4px;margin-top:8px}.ac-search-results button{display:grid!important;text-align:left!important;gap:3px;padding:8px!important;background:#1a302d!important;border:1px solid #b7e4da20!important;border-radius:8px!important;color:var(--ac-ink)!important}.ac-search-results small{color:var(--ac-muted)}
.ac-admin-shell dialog{max-height:calc(100dvh - 24px);overflow:auto}
@media(max-width:1150px){.ac-overview{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);grid-template-areas:"command summary" "commerce pricing" "activity activity"}.ac-flow{grid-template-columns:1fr}.ac-flow button{padding:7px!important;flex-direction:row;align-items:center;padding-right:26px!important}.ac-flow small{margin-left:auto}}
@media(max-width:720px){.ac-layout{grid-template-columns:minmax(0,1fr);gap:8px}.ac-topbar{grid-column:1;gap:8px}.ac-workspace{margin-left:0}.ac-search{order:5;flex-basis:100%;max-width:none}.ac-rail{position:static;padding:5px}.ac-rail nav{grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:4px}.ac-rail button,.ac-rail a{flex-direction:column;gap:4px;min-height:48px!important}.ac-rail button span,.ac-rail a span{position:static;display:block;background:none;border:0;color:inherit;font-size:10px;white-space:normal;padding:0;text-align:center}.ac-rail>a{display:none!important}.ac-overview{grid-template-columns:minmax(0,1fr);grid-template-areas:"summary" "command" "commerce" "pricing" "activity"}.ac-page-head{align-items:flex-start}.ac-head-actions{width:100%}.ac-head-actions>*{flex:1 1 110px}.ac-flow{grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}.ac-flow button{flex-direction:column;align-items:flex-start}.ac-flow small{margin-left:0}.ac-card-heading{flex-wrap:wrap}.ac-draft-status a{margin-left:0}}
@media(prefers-reduced-motion:reduce){.ac-admin-shell *, .ac-admin-shell *::before,.ac-admin-shell *::after{scroll-behavior:auto!important;animation:none!important;transition:none!important}}
`}</style>
  </div>;
}
