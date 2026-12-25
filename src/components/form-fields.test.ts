import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import {
  CREDENTIAL_AUTOCOMPLETE,
  nonCredentialFormProps,
  nonCredentialInputProps,
  secretInputProps,
} from './form-fields';
import { OTP_FIELD_ATTRIBUTES } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';

/**
 * DEF-018 guard: the browser must never auto-fill the e-mail or a saved password outside the credential fields.
 * Scans every .tsx file in src/ (components and pages, both locales share them) and fails when a field or form
 * lacks the no-autofill props, or when a credential autocomplete appears outside this allowlist.
 *
 * DEF-023 guard: every one-time code field (e-mailed or authenticator app code, CR-017) is the shared
 * `<OneTimeCodeInput>` (a text field with `autocomplete="one-time-code"`, never a password), and each sign-in step
 * is its own keyed form so React never turns the password `<input>` into the code `<input>`. Re-authentication
 * forms hold the code through `<ReauthCodeField>` (CR-017: "E-mail me a code" / "Use my app").
 */
const SRC = path.resolve(import.meta.dirname, '..');

/** file (relative to src/) → the `name` of each field allowed to carry a credential autocomplete. */
const CREDENTIAL_FIELDS: Record<string, Record<string, string>> = {
  'components/sign-in-flow.tsx': { email: 'username', password: 'current-password' },
  'components/reauth-form.tsx': { password: 'current-password' },
  'components/ai-connections-manager.tsx': { password: 'current-password' },
  'components/privacy-centre.tsx': { password: 'current-password' },
  'components/telegram-settings.tsx': { password: 'current-password' },
  // CR-017 (US-096): the authenticator switch asks for no password (RULE-091).
  // CR-017 B3 (US-099, US-100): change password (Settings and the forced screen) and forgot password.
  'components/change-password-form.tsx': {
    currentPassword: 'current-password',
    newPassword: 'new-password',
    confirmPassword: 'new-password',
  },
  'components/forgot-password-flow.tsx': {
    email: 'username',
    newPassword: 'new-password',
    confirmPassword: 'new-password',
  },
  // CR-020 C2 (US-103): the free sign-up.
  'components/sign-up-flow.tsx': {
    email: 'username',
    newPassword: 'new-password',
    confirmPassword: 'new-password',
  },
  // CR-020 C3 (US-128, US-130): the admin portal; the backup code field is not a credential of the browser.
  'components/admin/staff-sign-in-flow.tsx': { email: 'username', password: 'current-password' },
  'components/admin/staff-reauth-form.tsx': { password: 'current-password' },
  'components/admin/staff-setup-flow.tsx': {
    newPassword: 'new-password',
    confirmPassword: 'new-password',
  },
  'components/admin/staff-password-reset-flow.tsx': {
    email: 'username',
    newPassword: 'new-password',
    confirmPassword: 'new-password',
  },
  'components/admin/staff-password-form.tsx': {
    newPassword: 'new-password',
    confirmPassword: 'new-password',
  },
  // The one `<input>` behind every one-time code field (DEF-023).
  'components/one-time-code-input.tsx': { otp: 'one-time-code' },
};

/**
 * DEF-023: file → number of `<OneTimeCodeInput>` fields. CR-017: sign-in code step (e-mailed or app code), the
 * shared re-authentication code field (used by the four re-authentication forms) and the first app code of the
 * authenticator switch.
 */
const ONE_TIME_CODE_FIELDS: Record<string, number> = {
  'components/sign-in-flow.tsx': 1,
  'components/sign-up-flow.tsx': 1,
  'components/reauth-code-field.tsx': 1,
  'components/authenticator-settings.tsx': 1,
  'components/change-password-form.tsx': 1, // CR-017 B3: the confirmation code (e-mailed or app)
  'components/forgot-password-flow.tsx': 2, // CR-017 B3: the reset code and, with the app on, the app code
  // CR-020 C3: the staff sign-in and re-authentication share one field; the set-up has the e-mailed and the first app code.
  'components/admin/staff-code-field.tsx': 1,
  'components/admin/staff-setup-flow.tsx': 1,
  'components/admin/staff-app-setup.tsx': 1,
  'components/admin/staff-password-reset-flow.tsx': 1, // API-225: the e-mailed code; the app code is the shared field
};

const OTP_COMPONENT = 'OneTimeCodeInput';
/** Components that put a one-time code field into the form they are rendered in. */
const OTP_HOLDERS = new Set([OTP_COMPONENT, 'ReauthCodeField', 'StaffCodeField']);
/** The one password field of both apps: label, field and the eye. Its callers set name and autocomplete. */
const PASSWORD_COMPONENT = 'PasswordField';
const PASSWORD_FILE = 'components/ui/password-field.tsx';
const FIELD_TAGS = new Set(['input', 'textarea', 'select', OTP_COMPONENT, PASSWORD_COMPONENT]);
const CREDENTIAL_LOOKING = /e.?mail|user|login|pass/i;

interface Field {
  where: string;
  tag: string;
  spreads: string[];
  attrs: Map<string, ts.JsxAttribute>;
  credential: boolean;
}

function tsxFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const p = path.join(dir, entry);
    if (statSync(p).isDirectory()) tsxFiles(p, out);
    else if (p.endsWith('.tsx')) out.push(p);
  }
  return out;
}

function literal(a: ts.JsxAttribute | undefined): string | undefined {
  const init = a?.initializer;
  if (!init) return undefined;
  if (ts.isStringLiteral(init)) return init.text;
  if (ts.isJsxExpression(init) && init.expression) {
    const e = init.expression;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isTemplateExpression(e))
      return [e.head.text, ...e.templateSpans.map((s) => s.literal.text)].join('');
  }
  return undefined;
}

function describeElement(sf: ts.SourceFile, file: string, el: ts.JsxOpeningLikeElement): Field {
  const attrs = new Map<string, ts.JsxAttribute>();
  const spreads: string[] = [];
  for (const p of el.attributes.properties) {
    if (ts.isJsxSpreadAttribute(p)) spreads.push(p.expression.getText(sf));
    else attrs.set(p.name.getText(sf), p);
  }
  const line = sf.getLineAndCharacterOfPosition(el.getStart(sf)).line + 1;
  const autoComplete = literal(attrs.get('autoComplete'));
  const tag = el.tagName.getText(sf);
  return {
    where: `${file}:${line}`,
    tag,
    spreads,
    attrs,
    credential:
      (CREDENTIAL_AUTOCOMPLETE as readonly string[]).includes(autoComplete ?? '') ||
      OTP_HOLDERS.has(tag) ||
      spreads.includes('OTP_FIELD_ATTRIBUTES'),
  };
}

function scan() {
  const fields: Field[] = [];
  const forms: (Field & { hasCredential: boolean; hasOtp: boolean; hasPassword: boolean })[] = [];
  for (const abs of tsxFiles(SRC)) {
    const file = path.relative(SRC, abs).split(path.sep).join('/');
    const sf = ts.createSourceFile(
      abs,
      readFileSync(abs, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const visit = (node: ts.Node) => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const f = describeElement(sf, file, node);
        if (FIELD_TAGS.has(f.tag) && file !== PASSWORD_FILE) fields.push(f);
        if (f.tag === 'form') {
          let hasCredential = false;
          let hasOtp = false;
          let hasPassword = false;
          const inner = (n: ts.Node) => {
            if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n !== node) {
              const child = describeElement(sf, file, n);
              if (child.credential) hasCredential = true;
              if (OTP_HOLDERS.has(child.tag)) hasOtp = true;
              if (child.tag === PASSWORD_COMPONENT) hasPassword = true;
            }
            ts.forEachChild(n, inner);
          };
          inner(node.parent);
          forms.push({ ...f, hasCredential, hasOtp, hasPassword });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return { fields, forms };
}

const { fields, forms } = scan();
const nonCredential = fields.filter((f) => !f.credential);

describe('DEF-018 no auto-fill outside credential fields', () => {
  it('DEF-018 finds the fields of every screen (sanity check on the scan)', () => {
    // CR-009: the scope selects and agent checkboxes of three screens became one shared access picker.
    expect(fields.length).toBeGreaterThanOrEqual(111);
    expect(nonCredential.length).toBeGreaterThanOrEqual(98);
    expect(forms.length).toBeGreaterThanOrEqual(30);
  });

  it('TC-210 DEF-018 every non-credential input, textarea and select spreads the no-autofill props', () => {
    const missing = nonCredential
      .filter(
        (f) => !f.spreads.includes('nonCredentialInputProps') && !f.spreads.includes('secretInputProps'),
      )
      .map((f) => `${f.where} <${f.tag}>`);
    expect(missing).toEqual([]);
  });

  it('TC-210 DEF-018 no non-credential field overrides autocomplete or uses a password type', () => {
    const bad = nonCredential
      .filter((f) => f.attrs.has('autoComplete') || f.tag === PASSWORD_COMPONENT)
      .map((f) => f.where);
    expect(bad).toEqual([]);
  });

  it('every password field is the shared one with the eye, never a raw input', () => {
    const raw = fields.filter((f) => literal(f.attrs.get('type')) === 'password').map((f) => f.where);
    expect(raw).toEqual([]);
    expect(fields.filter((f) => f.tag === PASSWORD_COMPONENT)).toHaveLength(20);
  });

  it('TC-210 DEF-018 no non-credential field has a name or id that looks like e-mail, user, login or password', () => {
    const bad = nonCredential
      .flatMap((f) =>
        ['name', 'id'].map((k) => [f.where, k, literal(f.attrs.get(k))] as const).filter(([, , v]) => v),
      )
      .filter(([, , v]) => CREDENTIAL_LOOKING.test(v ?? ''))
      .map(([where, k, v]) => `${where} ${k}=${v}`);
    expect(bad).toEqual([]);
  });

  it('TC-210 DEF-018 secret fields (API keys) are masked text fields the app never pre-fills', () => {
    const secrets = fields.filter((f) => f.spreads.includes('secretInputProps'));
    expect(secrets.map((f) => literal(f.attrs.get('name')))).toEqual(['apiKey', 'apiKey']); // the platform's own connections (CR-022) and the customer's
    for (const f of secrets) {
      for (const k of ['type', 'value', 'defaultValue', 'style'])
        expect(f.attrs.has(k), `${f.where} ${k}`).toBe(false);
    }
  });

  it('TC-210 DEF-018 credential autocomplete appears only on the allow-listed sign-in and re-authentication fields', () => {
    const found = fields
      .filter((f) => f.credential && !OTP_HOLDERS.has(f.tag))
      .map((f) => {
        const file = f.where.split(':')[0] ?? '';
        const name = literal(f.attrs.get('name')) ?? '';
        return {
          where: f.where,
          file,
          name,
          value:
            literal(f.attrs.get('autoComplete')) ??
            (f.spreads.includes('OTP_FIELD_ATTRIBUTES') ? OTP_FIELD_ATTRIBUTES.autoComplete : undefined),
        };
      });
    const unexpected = found
      .filter((c) => CREDENTIAL_FIELDS[c.file]?.[c.name] !== c.value)
      .map((c) => c.where);
    expect(unexpected).toEqual([]);
    // Every allow-listed credential field still exists, so password managers keep working where they should.
    for (const [file, byName] of Object.entries(CREDENTIAL_FIELDS)) {
      for (const [name, value] of Object.entries(byName)) {
        expect(
          found.some((c) => c.file === file && c.name === name && c.value === value),
          `${file} ${name}`,
        ).toBe(true);
      }
    }
    // CR-017: no password on the switch (RULE-091); B3 adds 6 password fields; CR-020 C2 the 3 of the sign-up; C3 the 7 of the portal
    // and the 3 of its password reset.
    expect(found.length).toBe(26);
  });

  it('TC-210 DEF-018 every form without a credential field spreads the no-autofill form props; credential forms do not', () => {
    const missing = forms
      .filter((f) => !f.hasCredential && !f.spreads.includes('nonCredentialFormProps'))
      .map((f) => f.where);
    expect(missing).toEqual([]);
    const wrong = forms
      .filter((f) => f.hasCredential && f.spreads.includes('nonCredentialFormProps'))
      .map((f) => f.where);
    expect(wrong).toEqual([]);
  });

  it('DEF-018 the props render the autocomplete and password-manager ignore attributes', () => {
    const html = renderToStaticMarkup(
      createElement('input', { ...nonCredentialInputProps, name: 'label' }),
    ).toLowerCase();
    for (const a of [
      'autoComplete="off"',
      'data-1p-ignore="true"',
      'data-lpignore="true"',
      'data-bwignore="true"',
      'data-form-type="other"',
    ]) {
      expect(html).toContain(a.toLowerCase());
    }
    const form = renderToStaticMarkup(createElement('form', nonCredentialFormProps)).toLowerCase();
    expect(form).toContain('autocomplete="off"');
    expect(form).toContain('data-1p-ignore="true"');

    const secret = renderToStaticMarkup(
      createElement('input', { ...secretInputProps, name: 'apiKey' }),
    ).toLowerCase();
    expect(secret).toContain('type="text"');
    expect(secret).toContain('autocomplete="off"');
    expect(secret).toContain('-webkit-text-security:disc');
    expect(secret).toContain('spellcheck="false"');
    expect(secret).not.toContain(' value=');
    expect(secret).not.toContain('password');
  });

  it('DEF-023 every one-time code field is the shared one-time-code field, never a raw input', () => {
    const counts: Record<string, number> = {};
    for (const f of fields.filter((x) => x.tag === OTP_COMPONENT)) {
      const file = f.where.split(':')[0] ?? '';
      counts[file] = (counts[file] ?? 0) + 1;
      // The component owns name, type and autocomplete; callers cannot override them.
      for (const k of ['name', 'type', 'autoComplete', 'value', 'defaultValue'])
        expect(f.attrs.has(k), `${f.where} ${k}`).toBe(false);
    }
    expect(counts).toEqual(ONE_TIME_CODE_FIELDS);
    const raw = fields
      .filter((f) => f.tag === 'input' && literal(f.attrs.get('autoComplete')) === 'one-time-code')
      .map((f) => f.where);
    expect(raw).toEqual([]);
    const spreads = fields.filter((f) => f.spreads.includes('OTP_FIELD_ATTRIBUTES')).map((f) => f.where);
    expect(spreads).toEqual([expect.stringMatching(/^components\/one-time-code-input\.tsx:/)]);
  });

  it('DEF-023 each sign-in step is its own keyed form; the code steps hold no password field', () => {
    const signIn = forms.filter((f) => f.where.startsWith('components/sign-in-flow.tsx:'));
    const keys = signIn.map((f) => literal(f.attrs.get('key')));
    expect(keys).toEqual(['password', 'code']); // CR-017: no enrolment or recovery step at sign-in
    for (const f of signIn.filter((x) => x.hasOtp)) expect(f.hasPassword, f.where).toBe(false);
    // Re-authentication forms keep password + code (RULE-089): separate fields with their own autocomplete.
    const stepped = [
      'components/sign-in-flow.tsx:',
      'components/authenticator-settings.tsx:',
      'components/change-password-form.tsx:',
      'components/forgot-password-flow.tsx:',
      'components/sign-up-flow.tsx:',
      'components/admin/staff-sign-in-flow.tsx:',
      'components/admin/staff-setup-flow.tsx:',
      'components/admin/staff-app-setup.tsx:',
      'components/admin/staff-password-reset-flow.tsx:',
    ];
    const reauth = forms.filter((f) => f.hasOtp && !stepped.some((p) => f.where.startsWith(p)));
    expect(reauth.map((f) => f.where.split(':')[0]).sort()).toEqual([
      'components/admin/staff-reauth-form.tsx',
      'components/ai-connections-manager.tsx',
      'components/privacy-centre.tsx',
      'components/reauth-form.tsx',
      'components/telegram-settings.tsx',
    ]);
    for (const f of reauth) expect(f.hasPassword, f.where).toBe(true);
    // CR-017 Settings → authenticator switch: only the first app code, in its own keyed form, no password.
    const switchForms = forms.filter((f) => f.where.startsWith('components/authenticator-settings.tsx:'));
    expect(switchForms.map((f) => literal(f.attrs.get('key')))).toEqual(['on-enroll']);
    expect(switchForms.map((f) => [f.hasPassword, f.hasOtp])).toEqual([[false, true]]);
    // CR-017 B3: change and forgot password are keyed steps; the code steps never hold a password field.
    const stepsOf = (file: string) =>
      forms
        .filter((f) => f.where.startsWith(`components/${file}:`))
        .map((f) => [literal(f.attrs.get('key')) ?? '', f.hasPassword, f.hasOtp]);
    expect(stepsOf('change-password-form.tsx')).toEqual([
      ['check', true, false],
      ['code-', false, true],
    ]);
    expect(stepsOf('admin/staff-sign-in-flow.tsx')).toEqual([
      ['password', true, false],
      ['code', false, true],
    ]);
    expect(stepsOf('admin/staff-setup-flow.tsx')).toEqual([
      ['code', false, true],
      ['password', true, false],
    ]);
    // API-225 checks both codes and the new password together, so an app code does not run out while a password is chosen.
    expect(stepsOf('admin/staff-password-reset-flow.tsx')).toEqual([
      ['address', false, false],
      ['code', false, true],
      ['password', true, true],
    ]);
    expect(stepsOf('sign-up-flow.tsx')).toEqual([
      ['code', false, true],
      ['form', true, false],
    ]);
    expect(stepsOf('forgot-password-flow.tsx')).toEqual([
      ['email', false, false],
      ['code', false, true],
      ['app', false, true],
      ['new', true, false],
    ]);
  });

  it('DEF-023 the one-time-code field renders as a text field browsers and password managers keep the password out of', () => {
    const totp = renderToStaticMarkup(createElement(OneTimeCodeInput, { id: 'mfa-code' }));
    for (const a of [
      'type="text"',
      'autoComplete="one-time-code"',
      'inputMode="numeric"',
      'pattern="[0-9]{6}"',
      'name="otp"',
      'id="mfa-code"',
      'required=""',
      'dir="ltr"',
      'value=""',
      'data-1p-ignore="true"',
      'data-lpignore="true"',
      'data-bwignore="true"',
      'data-form-type="other"',
    ]) {
      expect(totp.toLowerCase()).toContain(a.toLowerCase());
    }
    expect(totp).toMatch(/maxLength="12"/i);
    expect(totp.toLowerCase()).not.toContain('password');
    expect(totp.toLowerCase()).not.toMatch(/autocomplete="(off|username|current-password)"/);

    expect(OTP_FIELD_ATTRIBUTES.type).toBe('text');
  });
});
