import { z } from 'zod';

export const resultSchema = z.discriminatedUnion('status', [
  z.object({
    postId: z.uuid(),
    originalKey: z.string(),
    status: z.literal('ready'),
    imageKey: z.string(),
    thumbKey: z.string(),
  }),
  z.object({
    postId: z.uuid(),
    originalKey: z.string(),
    status: z.literal('failed'),
  }),
]);
export type ImageResult = z.infer<typeof resultSchema>;
