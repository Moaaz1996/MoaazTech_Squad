import { z } from 'zod';

/** Request bodies (openapi.yaml components/schemas). */
export const signInRequestSchema = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(1).max(256),
});

export const mfaVerifyRequestSchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
  code: z.string().regex(/^([0-9]{6}|[A-Z0-9]{4}-[A-Z0-9]{4})$/),
});

export const mfaEnrollRequestSchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
});

export const mfaEnrollConfirmRequestSchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
  factorId: z.uuid(),
  code: z.string().regex(/^[0-9]{6}$/),
});

export const reauthRequestSchema = z.strictObject({
  password: z.string().min(1).max(256),
  code: z.string().regex(/^[0-9]{6}$/),
});
