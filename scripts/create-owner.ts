/**
 * One-time owner creation (ADR-004, RULE-065: there is no sign-up page).
 *
 *   npm run owner:create
 *
 * Prompts for the owner's e-mail, interface language and password (hidden), creates the user in Supabase
 * Auth with the server key, then creates the account, owner settings and notification preferences in the
 * database (DIRECT_DATABASE_URL, else DATABASE_URL). Refuses if an owner already exists. Nothing is written
 * to disk; the password is never printed or logged. CR-017: every sign-in needs the password and an e-mailed code
 * (the authenticator app is optional, Settings → Security); the password has 8 to 64 characters (RULE-096, counted
 * like the app counts them: Unicode characters after NFC).
 */
import { createInterface } from 'node:readline';

import { postgresDb, createSqlClient } from '../src/lib/db/client';
import { parseServerEnv } from '../src/lib/env';
import { createOwner } from '../src/modules/auth/owner-setup';
import { lengthReasons } from '../src/modules/auth/password-policy';
import { SupabaseAuthProvider } from '../src/modules/auth/supabase-auth-provider';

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
      resolve(answer.trim());
    });
  });
}

async function main(): Promise<void> {
  const env = parseServerEnv(process.env);
  const url = env.DIRECT_DATABASE_URL ?? env.DATABASE_URL;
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
  const password = await ask('Password (8 to 64 characters): ', true);
  const lengthProblem = lengthReasons(password)[0];
  if (lengthProblem === 'too_short') throw new Error('Use at least 8 characters.');
  if (lengthProblem === 'too_long') throw new Error('Use at most 64 characters.');
  if ((await ask('Repeat password: ', true)) !== password) throw new Error('Passwords do not match.');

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
