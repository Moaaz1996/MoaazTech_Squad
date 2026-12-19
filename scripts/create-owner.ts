/**
 * One-time owner creation (ADR-004, RULE-065: there is no sign-up page).
 *
 *   npm run owner:create
 *
 * Prompts for the owner's e-mail, interface language and password (hidden), creates the user in Supabase
 * Auth with the server key, then creates the account, owner settings and notification preferences in the
 * database (DIRECT_DATABASE_URL, else DATABASE_URL). Refuses if an owner already exists. Nothing is written
 * to disk; the password is never printed or logged. CR-017: every sign-in needs the password and an e-mailed code
 * (the authenticator app is optional, Settings → Security). CR-018 (RULE-097, RULE-098, EC-163): the password follows
 * the same rules as every password screen of the app (one shared definition, `ownerPasswordProblems`): 8 to 20
 * characters, an English capital letter, a small letter, a digit and a special character, English letters, digits
 * and special characters only; typed twice. Nothing is trimmed from a password.
 */
import { createInterface } from 'node:readline';

import { postgresDb, createSqlClient } from '../src/lib/db/client';
import { parseServerEnv } from '../src/lib/env';
import { createOwner, ownerPasswordProblems } from '../src/modules/auth/owner-setup';
import { PwnedPasswordsCheck } from '../src/modules/auth/password-policy';
import { SupabaseAuthProvider } from '../src/modules/auth/supabase-auth-provider';

/** CR-018 §3.5 (English texts; the script runs in an operator's terminal). */
const OWNER_PASSWORD_RULES = [
  'Password rules:',
  '- The password must be 8 to 20 characters long.',
  '- It must contain at least one English capital letter (A-Z).',
  '- It must contain at least one English small letter (a-z).',
  '- It must contain at least one digit (0-9).',
  '- It must contain at least one special character (e.g. @, #, $, !, %, &, *).',
  '- It may contain only English letters, digits and special characters, with no spaces or Arabic letters.',
].join('\n');

const OWNER_PASSWORD_MESSAGES: Record<ReturnType<typeof ownerPasswordProblems>[number], string> = {
  required: 'Please enter the password.',
  too_short: 'The password must be at least 8 characters.',
  too_long: 'The password must not be longer than 20 characters.',
  no_uppercase: 'The password must contain at least one English capital letter.',
  no_lowercase: 'The password must contain at least one English small letter.',
  no_digit: 'The password must contain at least one digit.',
  no_special: 'The password must contain at least one special character.',
  disallowed_character:
    'The password may contain only English letters, digits and special characters, with no spaces or Arabic letters.',
  confirm_mismatch: 'The passwords do not match.',
};

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Mask typed characters.
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
        if (s.includes(question)) process.stdout.write(s);
        else if (!s.includes('\n')) process.stdout.write('*');
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      // CR-018 RULE-097: a password is used exactly as typed (a space is a disallowed character, never trimmed).
      resolve(hidden ? answer : answer.trim());
    });
  });
}

async function main(): Promise<void> {
  const env = parseServerEnv(process.env);
  // CR-020 C1: a named system step (account, person, membership and login in one transaction): the system
  // connection, or the direct owner connection; never the tenant `msq_app` connection.
  const url = env.SYSTEM_DATABASE_URL ?? env.DIRECT_DATABASE_URL ?? env.DATABASE_URL;
  if (!url || !env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new Error(
      'Set DIRECT_DATABASE_URL (or DATABASE_URL), NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY first.',
    );
  }
  const email = await ask('Owner e-mail: ');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    throw new Error('That does not look like an e-mail address.');
  const language = (await ask('Interface language (ar/en) [ar]: ')) || 'ar';
  if (language !== 'ar' && language !== 'en') throw new Error('Choose ar or en.');
  process.stdout.write(`${OWNER_PASSWORD_RULES}\n`);
  const password = await ask('Password: ', true);
  const confirm = await ask('Repeat password: ', true);
  const problems = ownerPasswordProblems(password, confirm);
  if (problems.length > 0) {
    throw new Error(
      `The password does not meet the rules:\n${problems.map((r) => `- ${OWNER_PASSWORD_MESSAGES[r]}`).join('\n')}`,
    );
  }

  // SEC-039: RULE-097 "not a known leaked password" (k-anonymity range query; unreachable → accepted, Q-17).
  const leaked = await new PwnedPasswordsCheck().check(password);
  if (leaked === 'leaked')
    throw new Error(
      'This password appears in known data leaks and is weak. Choose a stronger password that you do not use elsewhere.',
    );
  if (leaked === 'unavailable')
    process.stdout.write('The leaked-password list could not be checked; the password was accepted.\n');

  const sql = createSqlClient(url, 1);
  try {
    const admin = new SupabaseAuthProvider({
      url: env.NEXT_PUBLIC_SUPABASE_URL,
      secretKey: env.SUPABASE_SECRET_KEY,
    });
    const { accountId } = await createOwner(postgresDb(sql), admin, {
      email,
      password,
      accountName: 'MoaazTech Squad',
      uiLanguage: language,
    });
    process.stdout.write(
      `Owner created (account ${accountId}). Sign in at /${language}/sign-in to set up the second factor.\n`,
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Failed.'}\n`);
  process.exitCode = 1;
});
