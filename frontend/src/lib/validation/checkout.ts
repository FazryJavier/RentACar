import { z } from "zod";
import { MESSAGES, cleanPhone } from "@/lib/validation/customer";

/** Client mirror of the checkout rules (the server stays the authority). */
export const CHECKOUT_MESSAGES = {
  terms: "Setujui syarat & ketentuan untuk melanjutkan",
  notes: "Catatan maksimal 500 karakter",
} as const;

const PHONE_PATTERN = /^(?:08\d{8,13}|\+?628\d{7,12})$/;
const NAME_PATTERN = /^[\p{L}\s.,'-]+$/u;

export const cleanLicense = (value: string) => value.replace(/[\s-]/g, "").toUpperCase();

export const checkoutSchema = z.object({
  renter_name: z
    .string()
    .trim()
    .min(2, MESSAGES.name)
    .max(100, MESSAGES.name)
    .regex(NAME_PATTERN, MESSAGES.name),
  renter_phone: z.string().refine((value) => PHONE_PATTERN.test(cleanPhone(value)), MESSAGES.phone),
  renter_license_number: z
    .string()
    .refine((value) => /^[A-Z0-9]{12,16}$/.test(cleanLicense(value)), MESSAGES.license),
  notes: z.string().max(500, CHECKOUT_MESSAGES.notes),
  terms_accepted: z.boolean().refine((value) => value, CHECKOUT_MESSAGES.terms),
});

export type CheckoutValues = z.infer<typeof checkoutSchema>;
