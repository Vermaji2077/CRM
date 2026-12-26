import { z } from 'zod';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]).{8,}$/;

const noSpacesEmail = z
  .string()
  .refine((v) => !/\s/.test(v), 'Email address cannot contain spaces')
  .transform((v) => v.toLowerCase())
  .pipe(
    z
      .string()
      .min(1, 'Work email address is required')
      .email('Please enter a valid work email address')
  );

const noMultipleSpacesName = (label: string = 'Name', max: number = 100) =>
  z
    .string()
    .refine((v) => !/\s{2,}/.test(v), `${label} cannot contain multiple consecutive spaces`)
    .transform((v) => v.trim())
    .pipe(
      z
        .string()
        .min(2, `${label} must be at least 2 characters long`)
        .max(max, `${label} cannot exceed ${max} characters`)
    );

const ROLE_VALUES = [
  'Super Admin',
  'Admin',
  'Manager',
  'Sales',
  'Support Executive',
  'Marketing Executive',
  'Viewer',
] as const;

export const loginSchema = z.object({
  email: noSpacesEmail,
  password: z
    .string()
    .min(1, 'Password cannot be empty')
    .refine((v) => !/\s/.test(v), 'Password cannot contain spaces'),
  targetRole: z
    .enum(['admin', 'user', ...ROLE_VALUES])
    .optional(),
});

export const registerSchema = z.object({
  name: noMultipleSpacesName('Name', 100),
  email: noSpacesEmail,
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .refine((v) => !/\s/.test(v), 'Password cannot contain spaces')
    .regex(
      STRONG_PASSWORD_REGEX,
      'Password must contain at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special symbol'
    ),
  role: z
    .enum(ROLE_VALUES)
    .default('Sales'),
  department: z
    .string()
    .refine((v) => !/\s{2,}/.test(v), 'Department cannot contain multiple consecutive spaces')
    .transform((v) => v.trim())
    .optional(),
  phone: z.string().trim().optional(),
  organizationId: z.string().trim().default('org_inbox_01'),
  selfRegister: z.boolean().optional(),
});

export const updateUserAccessSchema = z.object({
  role: z.enum(ROLE_VALUES).optional(),
  status: z.enum(['Active', 'Inactive']).optional(),
});

export const approveRegistrationRequestSchema = z.object({
  role: z.enum(ROLE_VALUES).default('Sales'),
  organizationId: z.string().trim().min(1).max(100).optional(),
  note: z.string().trim().max(300).optional(),
});

export const rejectRegistrationRequestSchema = z.object({
  note: z.string().trim().max(300).optional(),
});
