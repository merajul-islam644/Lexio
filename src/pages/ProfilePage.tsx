import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { SUPPORT_LANGUAGES } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { uploadAvatar } from '@/services/blocks-data';
import { readFeedback } from '@/services/db';
import type { FeedbackRecord } from '@/types';
import { useAvatarSrc } from '@/hooks/useAvatarSrc';
import { useEntitlements } from '@/hooks/useEntitlements';
import { formatDateMedium, localTimeZone } from '@/utils/dates';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Section } from '@/components/common/SectionCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { cn } from '@/utils/cn';

/** The learner's own page — identity, meanings language & region, appearance, session. */
export default function ProfilePage() {
  const { t } = useLocalization();

  return (
    <section className="animate-page-in">
      <div className="mb-4">
        <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">
          {t('nav.me', 'Profile')}
        </h1>
        <p className="mt-1 text-[14px] text-fg2">
          {t('settings.subProfile', 'Your identity, language for meanings, and appearance.')}
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <ProfileSection />
        <RegionSection />
        <SubscriptionSection />
        <FeedbackInboxSection />
        <AppearanceSection />
        <SessionSection />
      </div>
    </section>
  );
}

function ProfileSection() {
  const profile = useAppStore((s) => s.profile);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const { t } = useLocalization();
  const [name, setName] = useState(profile?.displayName ?? '');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [saving, setSaving] = useState(false);
  // The profile photo: the profile stores the storage fileId on avatarUrl;
  // display resolves it into a fresh download URL.
  const avatarSrc = useAvatarSrc(profile?.avatarUrl);
  const [uploading, setUploading] = useState(false);
  const initials = (profile?.displayName || 'L').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  const onAvatarPick = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error(t('settings.avatarTypeErr', 'Pick an image file (PNG or JPG).'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('settings.avatarSizeErr', 'The image is larger than 5 MB.'));
      return;
    }
    setUploading(true);
    try {
      const fileId = await uploadAvatar(file);
      await updateProfile({ avatarUrl: fileId });
      toast.success(t('settings.avatarDoneToast', 'Profile photo updated'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('settings.avatarErr', 'Could not upload the photo — try again'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Section title={t('settings.accountTitle', 'Account')} desc={t('settings.accountDesc', 'How you appear inside your workspace.')}>
      <div className="flex flex-col gap-3.5">
        <div className="flex items-center gap-4">
          <div className="relative">
            {avatarSrc ? (
              <img src={avatarSrc} alt={t('settings.avatarAlt', 'Profile photo')} className="h-16 w-16 rounded-full border border-line object-cover" />
            ) : (
              <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-soft text-[18px] font-bold text-accent-strong">
                {initials}
              </span>
            )}
            {uploading ? (
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-app/70">
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-accent" aria-hidden="true" />
              </span>
            ) : null}
          </div>
          <div className="flex flex-col gap-1">
            <input
              id="avatar-input"
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onAvatarPick(f); }}
            />
            <label
              htmlFor="avatar-input"
              className={cn('inline-flex h-8 w-fit cursor-pointer items-center rounded-btn border border-line bg-surface px-3 text-[12.5px] font-semibold text-fg2 transition-colors hover:bg-surface2 hover:text-fg', uploading && 'pointer-events-none opacity-60')}
            >
              {uploading ? t('settings.avatarUploading', 'Uploading…') : t('settings.avatarChange', 'Change photo')}
            </label>
            <p className="text-[11px] text-fg3">{t('settings.avatarHint', 'PNG or JPG — up to 5 MB.')}</p>
          </div>
        </div>
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-name" className="flex-col items-start gap-0.5"><span>{t('settings.displayName', 'Display name')}</span></Label>
          <Input id="set-name" className="max-w-[520px] flex-1" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-email" className="flex-col items-start gap-0.5">
            <span>{t('settings.email', 'Email')}</span>
            <span className="text-xs font-normal text-fg2">{t('settings.emailNote', 'Never shared — stored locally only')}</span>
          </Label>
          <Input id="set-email" type="email" className="max-w-[520px] flex-1" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <Button
            disabled={saving}
            onClick={async () => {
              if (!name.trim()) {
                toast.error(t('settings.nameEmptyErr', 'Display name cannot be empty'));
                return;
              }
              setSaving(true);
              try {
                await updateProfile({ displayName: name.trim(), email: email.trim() });
                toast(t('settings.detailsDoneToast', 'Details updated'));
              } catch (err) {
                toast.error(err instanceof Error ? err.message : t('settings.couldNotSave', 'Could not save'));
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? t('words.saving', 'Saving…') : t('settings.saveProfile', 'Save profile')}
          </Button>
        </div>
      </div>
    </Section>
  );
}

function RegionSection() {
  const profile = useAppStore((s) => s.profile);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const { t } = useLocalization();
  const [tz, setTz] = useState(profile?.timeZone ?? '');
  const [support, setSupport] = useState(profile?.preferredSupportLanguage ?? 'en');
  const [saving, setSaving] = useState(false);

  // Keep the picker in step with the profile — the boot-time support-language
  // heal may land after this section mounted.
  useEffect(() => {
    setSupport(profile?.preferredSupportLanguage ?? 'en');
  }, [profile?.preferredSupportLanguage]);

  return (
    <Section title={t('settings.regionTitle', 'Meanings & region')}>
      <div className="flex flex-col gap-3.5">
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-support" className="flex-col items-start gap-0.5">
            <span>{t('settings.supportLang', 'Support language')}</span>
            <span className="text-xs font-normal text-fg2">{t('settings.supportLangNote', 'Used for the Meaning and Sentence translation fields')}</span>
          </Label>
          <Select id="set-support" className="max-w-[520px] flex-1" value={support} onChange={(e) => setSupport(e.target.value)}>
            {SUPPORT_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name} · {l.nativeName}</option>)}
          </Select>
        </div>
        <div className="flex max-w-[520px] flex-col gap-1.5">
          <Label htmlFor="set-tz" className="flex-col items-start gap-0.5">
            <span>{t('settings.timeZone', 'Time zone')}</span>
            <span className="text-xs font-normal text-fg2">{t('settings.tzNote', 'Decides where “today” begins')}</span>
          </Label>
          <div className="flex items-center gap-2">
            <Input id="set-tz" value={tz} onChange={(e) => setTz(e.target.value)} className="flex-1" />
            <Button variant="secondary" size="sm" onClick={() => setTz(localTimeZone())}>{t('settings.detect', 'Detect')}</Button>
          </div>
        </div>
        <div>
          <Button
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await updateProfile({ preferredSupportLanguage: support, timeZone: tz.trim() });
                // An explicit choice here is final — the boot-time heal never
                // overrides a support language the learner picked themselves.
                try { localStorage.setItem('ll.support-lang-touched', '1'); } catch {}
                toast(t('settings.savedToast', 'Saved'));
              } catch (err) {
                toast.error(err instanceof Error ? err.message : t('settings.couldNotSave', 'Could not save'));
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? t('words.saving', 'Saving…') : t('settings.saveRegion', 'Save region & language')}
          </Button>
        </div>
      </div>
    </Section>
  );
}

/** Subscription & billing — the live plan row. Four states, all derived from
 *  the entitlements layer: trialing (dots + days left), Pro (plan + renewal,
 *  or the past-due warning), Lifetime (no renewal line), and expired (the
 *  danger row whose only door is the Plans dialog). No checkout is wired
 *  yet, so every money CTA says so honestly when pressed. */
function SubscriptionSection() {
  const ent = useEntitlements();
  const subscription = useAppStore((s) => s.subscription);
  const openPlans = useUiStore((s) => s.openPlans);
  const { t, language: uiLanguage } = useLocalization();

  const expired = ent.tier === 'expired';
  const pro = ent.tier === 'pro';
  const isLifetime = subscription?.plan === 'lifetime';
  const pastDue = subscription?.status === 'past_due';

  const note = pro
    ? isLifetime
      ? t('site.planLifetimeNote', 'Pay once — every feature, forever.')
      : pastDue
        ? t('plan.pastDueNote', 'A payment issue — Lexio keeps working while it is sorted out.')
        : subscription?.currentPeriodEnd
          ? t('plan.renewsOn', 'Renews {date}', { date: formatDateMedium(subscription.currentPeriodEnd, uiLanguage) })
          : ''
    : expired
      ? t('plan.expiredRowNote', 'Keep learning with Pro — your words are all safe.')
      : ent.daysLeft === 1
        ? t('plan.sectionTrialNoteOne', '{n} day left — ends {date}', { n: ent.daysLeft, date: formatDateMedium(ent.trialEndsOn, uiLanguage) })
        : t('plan.sectionTrialNoteMany', '{n} days left — ends {date}', { n: ent.daysLeft, date: formatDateMedium(ent.trialEndsOn, uiLanguage) });

  const cta = expired
    ? { label: t('site.planProCta', 'Choose Pro'), variant: 'default' as const, onClick: () => openPlans('trialEnded') }
    : pro
      ? { label: t('plan.manageBilling', 'Manage billing'), variant: 'secondary' as const, onClick: () => toast(t('plan.portalSoon', 'The billing portal opens here once billing is connected.')) }
      : { label: t('plan.seePlans', 'See plans'), variant: 'soft' as const, onClick: () => openPlans('browse') };

  return (
    <Section title={t('settings.billingTitle', 'Subscription & billing')} desc={t('plan.sectionDesc', 'Your plan, renewal date, and payment status.')}>
      <div
        className={cn(
          'flex max-w-[560px] flex-wrap items-center justify-between gap-3 rounded-btn border px-4 py-3.5',
          expired ? 'border-danger bg-danger-soft' : pro ? 'border-accent bg-accent-soft' : 'border-line bg-surface2',
        )}
      >
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-fg">
            {pro
              ? (isLifetime ? t('site.planLifetime', 'Lifetime') : t('site.planPro', 'Pro'))
              : expired
                ? t('plan.trialEndedTitle', 'Trial ended')
                : t('plan.trialTitle', 'Free trial')}
            {pro ? (
              <Badge variant="accent">{isLifetime ? t('site.planOnceBadge', 'One payment') : t('plan.currentBadge', 'Your plan')}</Badge>
            ) : expired ? (
              <Badge variant="danger">{t('plan.trialEndedTitle', 'Trial ended')}</Badge>
            ) : (
              <Badge variant="accent">{t('plan.trialBadge', 'Trial')}</Badge>
            )}
            {pastDue ? <Badge variant="warning">{t('plan.pastDueBadge', 'Payment issue')}</Badge> : null}
          </p>
          {note ? <p className="mt-0.5 text-[12.5px] text-fg2">{note}</p> : null}
        </div>
        <Button size="sm" variant={cta.variant} onClick={cta.onClick} className="shrink-0">
          {cta.label}
          {expired ? <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /> : null}
        </Button>
      </div>
    </Section>
  );
}

/** The website feedback inbox — the gateway's User-level READ returns every
 *  submission, so the signed-in owner sees what visitors sent. */
function FeedbackInboxSection() {
  const profile = useAppStore((s) => s.profile);
  const { t, language: uiLanguage } = useLocalization();
  const [items, setItems] = useState<FeedbackRecord[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    readFeedback()
      .then((rows) => { if (!cancelled) setItems(rows); })
      .catch(() => { if (!cancelled) setItems([]); });
    return () => { cancelled = true; };
  }, []);

  const typeMeta = (type: string) => {
    switch (type) {
      case 'feature':
        return { label: t('site.typeFeature', 'Feature request'), cls: 'bg-accent-soft text-accent-strong' };
      case 'improvement':
        return { label: t('site.typeImprovement', 'Improvement'), cls: 'bg-success-soft text-success-strong' };
      case 'wish':
        return { label: t('site.typeWish', 'Wish'), cls: 'bg-warning-soft text-warning-strong' };
      default:
        return { label: t('site.typeFeedback', 'Feedback'), cls: 'bg-surface2 text-fg2' };
    }
  };

  return (
    <Section title={t('settings.inboxTitle', 'Feedback inbox')} desc={t('settings.inboxDesc', 'What visitors sent from the website — newest first.')}>
      {items === null ? (
        <p role="status" className="text-[13px] text-fg2">{t('grammar.loading', 'Loading')}</p>
      ) : items.length === 0 ? (
        <p className="text-[13px] text-fg2">{t('settings.inboxEmpty', 'Nothing yet — submissions from the website land here.')}</p>
      ) : (
        <div className="flex flex-col divide-y divide-dashed divide-line rounded-xl border border-line">
          {items.map((f) => {
            const meta = typeMeta(f.type);
            return (
              <div key={f.id} className="px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold tracking-wide ${meta.cls}`}>{meta.label}</span>
                  {f.name ? (
                    <span className="text-[12.5px] font-semibold">{f.name}</span>
                  ) : (
                    <span className="text-[12.5px] italic text-fg3">{t('settings.inboxAnonymous', 'Anonymous')}</span>
                  )}
                  {f.email ? (
                    <a href={`mailto:${f.email}`} className="text-[12px] text-accent-strong hover:underline">{f.email}</a>
                  ) : null}
                  <span className="ml-auto text-[11.5px] text-fg3">{formatDateMedium(f.createdAt.slice(0, 10), uiLanguage)}</span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-fg2">{f.message}</p>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function AppearanceSection() {
  const theme = useAppStore((s) => s.settings.theme);
  const applyTheme = useAppStore((s) => s.applyTheme);
  const { t } = useLocalization();

  const options = [
    { value: 'light', label: t('theme.light', 'Light'), icon: <Sun className="h-4 w-4" /> },
    { value: 'dark', label: t('theme.dark', 'Dark'), icon: <Moon className="h-4 w-4" /> },
    { value: 'system', label: t('theme.system', 'System'), icon: <Monitor className="h-4 w-4" /> },
  ] as const;

  return (
    <Section title={t('settings.appearanceTitle', 'Appearance')}>
      <div className="flex max-w-[520px] flex-col gap-1.5">
        <span className="text-[13.5px] font-semibold">{t('theme.label', 'Theme')}</span>
        <div role="radiogroup" aria-label={t('theme.label', 'Theme')} className="flex gap-1.5">
          {options.map((o) => (
            <label
              key={o.value}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-btn border bg-surface px-3.5 py-2 text-[13.5px] font-semibold transition-colors',
                theme === o.value ? 'border-accent bg-accent-softer text-accent-strong' : 'border-line hover:border-line2',
              )}
            >
              <input
                type="radio"
                name="set-theme"
                value={o.value}
                checked={theme === o.value}
                onChange={() => applyTheme(o.value)}
                className="sr-only"
              />
              <span className={cn('flex', theme === o.value ? 'text-accent-strong' : 'text-fg2')}>{o.icon}</span>
              {o.label}
            </label>
          ))}
        </div>
      </div>
    </Section>
  );
}

function SessionSection() {
  const signOut = useAppStore((s) => s.signOut);
  const navigate = useNavigate();
  const { t } = useLocalization();
  return (
    <Section title={t('settings.sessionTitle', 'Session')}>
      <p className="mb-2.5 text-[13px] text-fg2">{t('settings.sessionNote', 'Signing out ends your session. All your words and progress stay safe in your Blocks account — sign back in to continue.')}</p>
      <Button
        variant="ghostDanger"
        onClick={async () => {
          await signOut();
          navigate('/welcome');
        }}
      >
        <LogOut className="h-4 w-4" />
        {t('profile.signOut', 'Sign out')}
      </Button>
    </Section>
  );
}
