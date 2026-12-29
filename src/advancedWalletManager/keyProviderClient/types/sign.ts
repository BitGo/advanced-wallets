import * as z from 'zod';

const SignBaseSchema = z.object({
  pub: z.string(),
  source: z.enum(['user', 'backup']),
  algorithm: z.string(),
});

const SignRecipientSchema = z.object({
  address: z.string(),
  amount: z.string(),
  data: z.string().optional(),
});

export const SignParamsSchema = SignBaseSchema.extend({
  signablePayload: z.string(),
  coin: z.string().optional(),
  recipients: z.array(SignRecipientSchema).optional(),
  expireTime: z.number().optional(),
  contractSequenceId: z.number().optional(),
  tokenContractAddress: z.string().optional(),
});

export const SignResponseSchema = z.object({
  signature: z.string().min(1),
});

export type SignParams = z.infer<typeof SignParamsSchema>;
export type SignResponse = z.infer<typeof SignResponseSchema>;
