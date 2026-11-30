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

/**
 * DEF-018 guard: the browser must never auto-fill the e-mail or a saved password outside the credential fields.
 * Scans every .tsx file in src/ (components and pages, both locales share them) and fails when a field or form
 * lacks the no-autofill props, or when a credential autocomplete appears outside this allowlist.
 */
const SRC = path.resolve(import.meta.dirname, '..');

/** file (relative to src/) → the `name` of each field allowed to carry a credential autocomplete. */
const CREDENTIAL_FIELDS: Record<string, Record<string, string>> = {
  'components/sign-in-flow.tsx': {
    email: 'username',
    password: 'current-password',
    code: 'one-time-code', // TOTP code, recovery code and the enrolment code share this name
  },
  'components/reauth-form.tsx': { password: 'current-password', code: 'one-time-code' },
  'components/ai-connections-manager.tsx': { password: 'current-password', code: 'one-time-code' },
  'components/privacy-centre.tsx': { password: 'current-password', code: 'one-time-code' },
  'components/telegram-settings.tsx': { password: 'current-password', code: 'one-time-code' },
};

const FIELD_TAGS = new Set(['input', 'textarea', 'select']);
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
  return {
    where: `${file}:${line}`,
    tag: el.tagName.getText(sf),
    spreads,
    attrs,
    credential: (CREDENTIAL_AUTOCOMPLETE as readonly string[]).includes(autoComplete ?? ''),
  };
}

function scan() {
  const fields: Field[] = [];
  const forms: (Field & { hasCredential: boolean })[] = [];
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
        if (FIELD_TAGS.has(f.tag)) fields.push(f);
        if (f.tag === 'form') {
          let hasCredential = false;
          const inner = (n: ts.Node) => {
            if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n !== node) {
              if (describeElement(sf, file, n).credential) hasCredential = true;
            }
            ts.forEachChild(n, inner);
          };
          inner(node.parent);
          forms.push({ ...f, hasCredential });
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
    expect(fields.length).toBeGreaterThanOrEqual(112);
    expect(nonCredential.length).toBeGreaterThanOrEqual(100);
    expect(forms.length).toBeGreaterThanOrEqual(30);
  });

  it('DEF-018 every non-credential input, textarea and select spreads the no-autofill props', () => {
    const missing = nonCredential
      .filter(
        (f) => !f.spreads.includes('nonCredentialInputProps') && !f.spreads.includes('secretInputProps'),
      )
      .map((f) => `${f.where} <${f.tag}>`);
    expect(missing).toEqual([]);
  });

  it('DEF-018 no non-credential field overrides autocomplete or uses a password type', () => {
    const bad = nonCredential
      .filter((f) => f.attrs.has('autoComplete') || literal(f.attrs.get('type')) === 'password')
      .map((f) => f.where);
    expect(bad).toEqual([]);
  });

  it('DEF-018 no non-credential field has a name or id that looks like e-mail, user, login or password', () => {
    const bad = nonCredential
      .flatMap((f) =>
        ['name', 'id'].map((k) => [f.where, k, literal(f.attrs.get(k))] as const).filter(([, , v]) => v),
      )
      .filter(([, , v]) => CREDENTIAL_LOOKING.test(v ?? ''))
      .map(([where, k, v]) => `${where} ${k}=${v}`);
    expect(bad).toEqual([]);
  });

  it('DEF-018 secret fields (API keys) are masked text fields the app never pre-fills', () => {
    const secrets = fields.filter((f) => f.spreads.includes('secretInputProps'));
    expect(secrets.map((f) => literal(f.attrs.get('name')))).toEqual(['apiKey']);
    for (const f of secrets) {
      for (const k of ['type', 'value', 'defaultValue', 'style'])
        expect(f.attrs.has(k), `${f.where} ${k}`).toBe(false);
    }
  });

  it('DEF-018 credential autocomplete appears only on the allow-listed sign-in and re-authentication fields', () => {
    const found = fields
      .filter((f) => f.credential)
      .map((f) => {
        const file = f.where.split(':')[0] ?? '';
        const name = literal(f.attrs.get('name')) ?? '';
        return { where: f.where, file, name, value: literal(f.attrs.get('autoComplete')) };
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
    expect(found.length).toBe(12);
  });

  it('DEF-018 every form without a credential field spreads the no-autofill form props; credential forms do not', () => {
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
});
