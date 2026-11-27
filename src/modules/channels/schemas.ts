import { z } from 'zod';

/** API-099 path parameter. */
export const linkIdSchema = z.uuid();

const userSchema = z.looseObject({
  id: z.number().int(),
  is_bot: z.boolean().optional(),
  first_name: z.string().max(256).optional(),
  username: z.string().max(64).optional(),
  language_code: z.string().max(16).optional(),
});
const chatSchema = z.looseObject({ id: z.number().int(), type: z.string().max(32) });
const messageSchema = z.looseObject({
  message_id: z.number().int(),
  from: userSchema.optional(),
  chat: chatSchema,
  text: z.string().max(10_000).optional(),
});

/**
 * API-100 body: the parts of a Telegram Update the app reads (only `message` and `callback_query` are subscribed,
 * ADR-012). Unknown members are kept and ignored.
 */
export const telegramUpdateSchema = z.looseObject({
  update_id: z.number().int(),
  message: messageSchema.optional(),
  callback_query: z
    .looseObject({
      id: z.string().max(100),
      from: userSchema,
      message: messageSchema.optional(),
      data: z.string().max(64).optional(),
    })
    .optional(),
});
export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;
