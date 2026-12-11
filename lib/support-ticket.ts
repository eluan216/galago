import { z } from "zod";

export const supportSubjects = [
  "Wallet funding",
  "Airtime or data",
  "Bill payment",
  "Refund",
  "Account access",
  "Something else",
] as const;

export type SupportSubject = (typeof supportSubjects)[number];

const subjectSet = new Set<string>(supportSubjects);

export const supportTicketSchema = z.object({
  name: z
    .string({ required_error: "Enter your name." })
    .trim()
    .min(1, "Enter your name.")
    .max(120, "Name is too long."),
  email: z
    .string({ required_error: "Enter your email." })
    .trim()
    .email("Enter a valid email address.")
    .max(320, "Email is too long."),
  subject: z
    .string({ required_error: "Choose a subject." })
    .trim()
    .refine((value) => subjectSet.has(value), "Choose a subject."),
  message: z
    .string({ required_error: "Describe what you need." })
    .trim()
    .min(10, "Describe the issue in at least a few words.")
    .max(4000, "Message is too long."),
  /** Honeypot. Real visitors leave this empty. */
  website: z.string().optional(),
});

export type SupportTicketInput = z.infer<typeof supportTicketSchema>;

export function parseSupportTicket(body: unknown) {
  return supportTicketSchema.safeParse(body);
}
