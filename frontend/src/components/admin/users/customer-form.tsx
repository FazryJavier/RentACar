"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, Input, Textarea } from "@/components/ui";
import { customersApi, type AdminCustomer, type CustomerBody } from "@/lib/admin-users";
import { SaveAlertView } from "../crud/save-alert";
import { useSaveErrors } from "../crud/save-errors";

const PHONE = /^(?:08\d{8,13}|\+?628\d{7,12})$/;
const LICENSE = /^[A-Z0-9]{12,16}$/;

const cleanPhone = (text: string) => text.replace(/[\s\-.()]/g, "");
const cleanLicense = (text: string) => text.replace(/[\s-]/g, "").toUpperCase();

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama wajib diisi (2–100 karakter)")
    .max(100, "Nama wajib diisi (2–100 karakter)"),
  email: z.string().trim().max(254, "Email tidak valid").email("Email tidak valid"),
  phone: z.string().refine((text) => PHONE.test(cleanPhone(text.trim())), "Nomor HP tidak valid"),
  address: z.string().trim().max(255, "Alamat maksimal 255 karakter"),
  license_number: z
    .string()
    .refine(
      (text) => text.trim() === "" || LICENSE.test(cleanLicense(text)),
      "Nomor SIM tidak valid",
    ),
});
type Values = z.infer<typeof schema>;

const FIELDS = ["name", "email", "phone", "address", "license_number"] as const;

function toValues(customer: AdminCustomer): Values {
  return {
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
    address: customer.address ?? "",
    license_number: "",
  };
}

export const CUSTOMER_FORM_ID = "customer-form";

/** Super Admin edits a customer; the licence is only sent when a new number is typed. */
export function CustomerForm({
  customer,
  onSaved,
}: {
  customer: AdminCustomer;
  onSaved: (customer: AdminCustomer) => void;
}) {
  const [current, setCurrent] = useState(customer);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: toValues(customer),
  });
  const { alert, setAlert, handle } = useSaveErrors(form.setError, FIELDS);
  const errors = form.formState.errors;

  const submit = form.handleSubmit(async (values) => {
    setAlert(null);
    const body: Partial<CustomerBody> & { version: number } = {
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      address: values.address.trim() || null,
      version: current.version,
    };
    if (values.license_number.trim() !== "") {
      body.license_number = values.license_number;
    }
    try {
      onSaved(await customersApi.update(current.id, body));
    } catch (error) {
      handle(error);
    }
  });

  async function reload() {
    const latest = await customersApi.get(current.id);
    setCurrent(latest);
    form.reset(toValues(latest));
    setAlert(null);
  }

  return (
    <form id={CUSTOMER_FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <SaveAlertView alert={alert} onReload={reload} />
      <Field label="Nama" error={errors.name?.message} required>
        <Input size="sm" autoComplete="off" {...form.register("name")} />
      </Field>
      <Field label="Email" error={errors.email?.message} required>
        <Input size="sm" type="email" autoComplete="off" {...form.register("email")} />
      </Field>
      <Field label="Nomor HP" help="Contoh 0812 3456 7890." error={errors.phone?.message} required>
        <Input
          size="sm"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          {...form.register("phone")}
        />
      </Field>
      <Field label="Alamat" error={errors.address?.message}>
        <Textarea size="sm" rows={2} {...form.register("address")} />
      </Field>
      <Field
        label="Nomor SIM baru"
        help={`Kosongkan agar tidak berubah${current.license_number_masked ? ` (saat ini ${current.license_number_masked})` : ""}.`}
        error={errors.license_number?.message}
      >
        <Input size="sm" autoComplete="off" {...form.register("license_number")} />
      </Field>
    </form>
  );
}
