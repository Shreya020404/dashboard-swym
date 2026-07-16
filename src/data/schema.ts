import { z } from 'zod'

export const MerchantSchema = z.object({
  merchant_id: z.string(),
  name: z.string(),
  signup_date: z.string().date(),
  last_transaction_date: z.string().date(),
  monthly_gmv_trend: z.tuple([z.number(), z.number(), z.number()]),
  open_support_tickets: z.number().int().nonnegative(),
  resolved_support_tickets_last_30d: z.number().int().nonnegative(),
  failed_payment_count_last_30d: z.number().int().nonnegative(),
  login_frequency_last_30d: z.number().int().nonnegative(),
})

export const DatasetSchema = z.object({
  as_of_date: z.string().date(),
  merchants: z.array(MerchantSchema),
})

export type ValidatedMerchant = z.infer<typeof MerchantSchema>
export type ValidatedDataset = z.infer<typeof DatasetSchema>
