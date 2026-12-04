"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Checkbox, Field, Input, Select } from "@/components/ui";
import {
  adminAccountsApi,
  type AdminAccount,
  type AdminAccountBody,
  type AdminRole,
} from "@/lib/admin-users";
import { SaveAlertView } from "../crud/save-alert";
import { useSaveErrors } from "../crud/save-errors";
import { ROLE_BADGE } from "./labels";

const PASSWORD_MESSAGE = "Kata sandi minimal 8 karakter berisi huruf dan angka";

function schemaFor(creating: boolean) {
  const password = z
    .string()
    .refine(
      (text) =>
        (!creating && text === "") ||
        (text.length >= 8 && text.length <= 72 && /[A-Za-z]/.test(text) && /\d/.test(text)),
      PASSWORD_MESSAGE,
    );

  return z
    .object({
      name: z
        .string()
        .trim()
        .min(2, "Nama wajib diisi (2–100 karakter)")
        .max(100, "Nama wajib diisi (2–100 karakter)"),
      email: z.string().trim().max(254, "Email tidak valid").email("Email tidak valid"),
      password,
      password_confirmation: z.string(),
      role: z.enum(["super_admin", "staff"]),
      branch_id: z.string(),
      is_active: z.boolean(),
    })
    .refine((values) => values.password === values.password_confirmation, {
      path: ["password_confirmation"],
      message: "Konfirmasi kata sandi tidak cocok",
    })
    .refine(
      (values) =>
        values.password === "" ||
        values.password.toLowerCase() !== values.email.trim().toLowerCase(),
      { path: ["password"], message: "Kata sandi tidak boleh sama dengan email" },
    )
    .refine((values) => values.role === "super_admin" || values.branch_id !== "", {
      path: ["branch_id"],
      message: "Cabang wajib dipilih untuk Staf",
    });
}
type Values = z.infer<ReturnType<typeof schemaFor>>;

const FIELDS = [
  "name",
  "email",
  "password",
  "password_confirmation",
  "role",
  "branch_id",
  "is_active",
] as const;

const ROLE_OPTIONS = (Object.keys(ROLE_BADGE) as AdminRole[]).map((role) => ({
  value: role,
  label: ROLE_BADGE[role].label,
}));

function toValues(record: AdminAccount | null): Values {
  return {
    name: record?.name ?? "",
    email: record?.email ?? "",
    password: "",
    password_confirmation: "",
    role: record?.role ?? "staff",
    branch_id: record?.branch ? String(record.branch.id) : "",
    is_active: record?.is_active ?? true,
  };
}

export const ADMIN_FORM_ID = "admin-form";

/**
 * Create or edit an admin account. The branch is shown (and sent) only for Staf; the signed-in
 * admin cannot change their own role or active status.
 */
export function AdminForm({
  record,
  branches,
  onDone,
}: {
  record: AdminAccount | null;
  branches: { value: string; label: string }[];
  onDone: (message: string) => void;
}) {
  const creating = record === null;
  const [current, setCurrent] = useState(record);
  const form = useForm<Values>({
    resolver: zodResolver(schemaFor(creating)),
    defaultValues: toValues(record),
  });
  const { alert, setAlert, handle } = useSaveErrors(form.setError, FIELDS);
  const errors = form.formState.errors;
  const role = useWatch({ control: form.control, name: "role" });
  const self = current?.is_self ?? false;

  const submit = form.handleSubmit(async (values) => {
    setAlert(null);
    const body: AdminAccountBody = {
      name: values.name.trim(),
      email: values.email.trim(),
      role: values.role,
      is_active: values.is_active,
      ...(values.role === "staff" ? { branch_id: Number(values.branch_id) } : {}),
      ...(values.password
        ? { password: values.password, password_confirmation: values.password_confirmation }
        : {}),
    } as AdminAccountBody;
    try {
      const saved = current
        ? await adminAccountsApi.update(current.id, { ...body, version: current.version })
        : await adminAccountsApi.create(body);
      setCurrent(saved);
      onDone(creating ? "Akun admin dibuat" : "Akun admin disimpan");
    } catch (error) {
      handle(error);
    }
  });

  async function reload() {
    if (!current) {
      return;
    }
    const page = await adminAccountsApi.list({ q: current.email, per_page: "10" });
    const latest = page.data.find((item) => item.id === current.id);
    if (latest) {
      setCurrent(latest);
      form.reset(toValues(latest));
    }
    setAlert(null);
  }

  return (
    <form id={ADMIN_FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <SaveAlertView alert={alert} onReload={reload} />
      <Field label="Nama" error={errors.name?.message} required>
        <Input size="sm" autoComplete="off" {...form.register("name")} />
      </Field>
      <Field label="Email" error={errors.email?.message} required>
        <Input size="sm" type="email" autoComplete="off" {...form.register("email")} />
      </Field>
      <Field
        label={creating ? "Kata sandi" : "Kata sandi baru"}
        help={creating ? "Minimal 8 karakter, huruf dan angka." : "Kosongkan agar tidak berubah."}
        error={errors.password?.message}
        required={creating}
      >
        <Input
          size="sm"
          type="password"
          autoComplete="new-password"
          {...form.register("password")}
        />
      </Field>
      <Field
        label="Konfirmasi kata sandi"
        error={errors.password_confirmation?.message}
        required={creating}
      >
        <Input
          size="sm"
          type="password"
          autoComplete="new-password"
          {...form.register("password_confirmation")}
        />
      </Field>
      <Field
        label="Peran"
        help={self ? "Anda tidak bisa mengubah peran akun sendiri." : undefined}
        error={errors.role?.message}
        required
      >
        <Controller
          control={form.control}
          name="role"
          render={({ field }) => (
            <Select
              size="sm"
              options={ROLE_OPTIONS}
              value={field.value}
              disabled={self}
              onValueChange={(value) => field.onChange(value as AdminRole)}
            />
          )}
        />
      </Field>
      {role === "staff" ? (
        <Field label="Cabang" error={errors.branch_id?.message} required>
          <Controller
            control={form.control}
            name="branch_id"
            render={({ field }) => (
              <Select
                size="sm"
                options={branches}
                placeholder="Pilih cabang"
                value={field.value || undefined}
                onValueChange={field.onChange}
              />
            )}
          />
        </Field>
      ) : null}
      <Controller
        control={form.control}
        name="is_active"
        render={({ field }) => (
          <Checkbox
            label="Akun aktif (bisa masuk ke admin panel)"
            checked={field.value}
            disabled={self}
            onCheckedChange={field.onChange}
          />
        )}
      />
    </form>
  );
}
