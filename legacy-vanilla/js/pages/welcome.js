/**
 * Welcome / local sign-in. This is the onboarding gate: creates the local
 * account profile, picks a first target language, and (optionally) seeds
 * demo data. All data stays on this device — the storage adapter is the
 * single seam to swap in a real backend later.
 */
import { el, clear, errorPanel } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import {
  createProfile, addLanguage, signIn, getProfile, seedDemoData,
} from '../store/db.js';
import { localTimeZone } from '../utils/dates.js';
import { SUPPORT_LANGUAGES, LANGUAGE_CATALOG } from '../data/languages.js';

export async function renderWelcome(root, { hasProfile = false } = {}) {
  try {
    const wrap = el('div', { class: 'welcome' });

    if (hasProfile) {
      const profile = await getProfile();
      wrap.appendChild(el('div', { class: 'welcome-back' },
        el('div', { class: 'welcome-back-card' },
          el('span', { class: 'brand-mark brand-mark-lg', html: icon('book-open', 22) }),
          el('h1', {}, `Welcome back, ${profile.displayName.split(' ')[0]}`),
          el('p', { class: 'muted' }, 'Your words and progress are right where you left them.'),
          el('button', { class: 'btn btn-primary btn-lg', type: 'button', 'data-continue': '' }, 'Continue learning'),
        ),
      ));
      clear(root).appendChild(wrap);
      wrap.querySelector('[data-continue]').addEventListener('click', async () => {
        await signIn();
        location.reload();
      });
      return;
    }

    // ------------------------------------------------------- first run
    const brand = el('div', { class: 'welcome-brand' },
      el('div', { class: 'welcome-logo' },
        el('span', { class: 'brand-mark brand-mark-lg', html: icon('book-open', 22) }),
        el('span', { class: 'brand-name brand-name-lg' }, 'Lexio'),
      ),
      el('h1', { class: 'welcome-title' }, 'Your personal vocabulary workspace'),
      el('p', { class: 'welcome-tagline' }, 'Organize words by CEFR level and letter, log today’s learning, and revisit what slips away.'),
      el('ul', { class: 'welcome-points' },
        el('li', {}, el('span', { class: 'welcome-point-icon', html: icon('calendar', 16) }), 'A daily log per letter — today’s words file themselves under today’s date'),
        el('li', {}, el('span', { class: 'welcome-point-icon', html: icon('layers', 16) }), 'CEFR A1–C2, with each language’s real alphabet, not just A–Z'),
        el('li', {}, el('span', { class: 'welcome-point-icon', html: icon('rotate-ccw', 16) }), 'Spaced review for hard and often-forgotten words'),
      ),
      el('p', { class: 'welcome-privacy muted' }, 'Private by default — your data stays on this device.'),
    );

    const form = el('form', { class: 'welcome-form card', novalidate: true },
      el('h2', { class: 'welcome-form-title' }, 'Set up your workspace'),
    );

    function field(labelText, control, hint = null) {
      return el('div', { class: 'field' },
        el('label', { class: 'field-label', for: control.id },
          el('span', {}, labelText),
          hint ? el('span', { class: 'field-optional muted' }, hint) : null,
        ),
        control,
      );
    }

    const nameInput = el('input', { class: 'input', type: 'text', id: 'wl-name', placeholder: 'e.g. Nadia', 'data-autofocus': '' });
    const emailInput = el('input', { class: 'input', type: 'email', id: 'wl-email', placeholder: 'you@example.com' });
    const supportSelect = el('select', { class: 'select', id: 'wl-support' });
    for (const l of SUPPORT_LANGUAGES) {
      supportSelect.appendChild(el('option', { value: l.code, selected: l.code === 'en' }, `${l.name} · ${l.nativeName}`));
    }
    const langSelect = el('select', { class: 'select', id: 'wl-lang' });
    for (const l of LANGUAGE_CATALOG) {
      langSelect.appendChild(el('option', { value: l.code, selected: l.code === 'de' }, `${l.name} · ${l.nativeName}`));
    }
    const demoCheck = el('input', { class: 'checkbox-input', type: 'checkbox', id: 'wl-demo' });

    form.appendChild(field('Your name', nameInput, 'optional'));
    form.appendChild(field('Email', emailInput, 'optional'));
    form.appendChild(field('I write meanings in', supportSelect));
    form.appendChild(field('I’m learning', langSelect));
    form.appendChild(el('label', { class: 'checkbox-row', for: 'wl-demo' },
      demoCheck,
      el('span', { class: 'checkbox-text' }, 'Explore first with sample German words'),
    ));

    const startBtn = el('button', { class: 'btn btn-primary btn-lg', type: 'submit' }, 'Start learning');
    form.appendChild(startBtn);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      startBtn.disabled = true;
      startBtn.textContent = 'Setting up…';
      try {
        await createProfile({
          displayName: nameInput.value,
          email: emailInput.value,
          supportLanguage: supportSelect.value,
          timeZone: localTimeZone(),
        });
        await addLanguage(langSelect.value);
        if (demoCheck.checked) await seedDemoData();
        await signIn();
        location.reload();
      } catch (err) {
        startBtn.disabled = false;
        startBtn.textContent = 'Start learning';
        toast(err.message || 'Setup failed — please try again', 'error');
      }
    });

    wrap.appendChild(el('div', { class: 'welcome-grid' }, brand, form));
    clear(root).appendChild(wrap);
  } catch (err) {
    console.error(err);
    clear(root).appendChild(errorPanel(err.message || 'Could not show the welcome screen.', () => renderWelcome(root, { hasProfile })));
  }
}
