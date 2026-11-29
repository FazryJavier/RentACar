"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CarFront } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Controller, useForm } from "react-hook-form";
import { FormAlert } from "@/components/auth/form-alert";
import { useApiFormErrors } from "@/components/auth/use-api-form";
import {
  Button,
  Checkbox,
  EmptyState,
  Field,
  Input,
  Skeleton,
  Stepper,
  Textarea,
} from "@/components/ui";
import { useCurrentCustomer } from "@/hooks/useCurrentCustomer";
import { ApiError } from "@/lib/api";
import { bookingKeys, createBooking, type MyBooking } from "@/lib/bookings";
import {
  checkoutHref,
  clearSelection,
  loadSelection,
  selectionFromParams,
  type CheckoutSelection,
} from "@/lib/checkout-selection";
import {
  fetchAvailability,
  fetchPublicCar,
  publicKeys,
  type PublicCarDetail,
  type RentalQuery,
} from "@/lib/public-api";
import { checkoutSchema, cleanLicense, type CheckoutValues } from "@/lib/validation/checkout";
import { cleanPhone } from "@/lib/validation/customer";
import { CarTakenDialog, PriceChangedDialog, type PriceChange } from "./checkout-dialogs";
import { CheckoutSummary } from "./checkout-summary";
import { CHECKOUT_STEPS } from "./steps";

const FIELDS = [
  "renter_name",
  "renter_phone",
  "renter_license_number",
  "notes",
  "terms_accepted",
] as const;

const linkClass =
  "text-accent hover:text-accent-hover focus-visible:focus-ring rounded-sm underline";

function errorCode(error: unknown): string | null {
  return error instanceof ApiError ? (error.errors[0]?.code ?? null) : null;
}

function newKey(): string {
  return crypto.randomUUID();
}

/** `/checkout`: restores the selection (URL first, then sessionStorage) and shows the form. */
export function CheckoutPage() {
  const router = useRouter();
  const params = useSearchParams();
  const selection = selectionFromParams(params);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (selection) {
      return;
    }
    const stored = loadSelection();
    if (stored) {
      router.replace(checkoutHref(stored));
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMissing(true);
    }
  }, [selection, router]);

  if (!selection) {
    return missing ? (
      <div className="max-w-page mx-auto px-4 py-16 md:px-6 xl:px-8">
        <EmptyState
          icon={CarFront}
          title="Belum ada mobil yang dipilih"
          description="Pilih mobil dan tanggal sewa di halaman Armada terlebih dahulu."
          action={
            <Button asChild>
              <Link href="/armada">Lihat Armada</Link>
            </Button>
          }
        />
      </div>
    ) : (
      <CheckoutSkeleton />
    );
  }

  return (
    <CheckoutLoader
      key={`${selection.car}|${selection.pickupAt}|${selection.returnAt}`}
      selection={selection}
    />
  );
}

function CheckoutSkeleton() {
  return (
    <div
      aria-busy="true"
      className="max-w-page mx-auto flex flex-col gap-6 px-4 py-10 md:px-6 xl:px-8"
    >
      <Skeleton className="h-8 w-64" />
      <div className="grid gap-8 lg:grid-cols-3">
        <Skeleton className="h-96 rounded-lg lg:col-span-2" />
        <Skeleton className="h-80 rounded-lg" />
      </div>
    </div>
  );
}

function CheckoutLoader({ selection }: { selection: CheckoutSelection }) {
  const car = useQuery({
    queryKey: ["public-car", selection.car],
    queryFn: ({ signal }) => fetchPublicCar(selection.car, { signal }),
    staleTime: 60_000,
    retry: false,
  });

  if (car.isPending) {
    return <CheckoutSkeleton />;
  }
  if (car.isError) {
    return (
      <div className="max-w-page mx-auto px-4 py-16 md:px-6 xl:px-8">
        <EmptyState
          icon={CarFront}
          title="Mobil tidak ditemukan"
          description="Mobil ini sudah tidak tersedia untuk disewa. Pilih mobil lain di halaman Armada."
          action={
            <Button asChild>
              <Link href="/armada">Lihat Armada</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return <CheckoutForm car={car.data} selection={selection} />;
}

function CheckoutForm({ car, selection }: { car: PublicCarDetail; selection: CheckoutSelection }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { customer } = useCurrentCustomer();
  const rental: RentalQuery = {
    branch: car.branch.slug,
    pickupAt: selection.pickupAt,
    returnAt: selection.returnAt,
  };
  const availability = useQuery({
    queryKey: publicKeys.availability(car.slug, rental),
    queryFn: ({ signal }) => fetchAvailability(car.slug, rental, { signal }),
    staleTime: 30_000,
    retry: false,
  });

  /** A price the customer confirmed after a 409 price_changed (replaces the loaded one). */
  const [confirmed, setConfirmed] = useState<PriceChange | null>(null);
  const [priceChange, setPriceChange] = useState<PriceChange | null>(null);
  const [carTaken, setCarTaken] = useState(false);
  const [limitReached, setLimitReached] = useState(false);
  const attempt = useRef<{ key: string; signature: string } | null>(null);
  const submitting = useRef(false);

  const price = confirmed?.price ?? availability.data?.price ?? null;
  const token = confirmed?.price_token ?? availability.data?.price_token ?? null;
  const unavailable = availability.isError
    ? "unknown"
    : availability.data && !availability.data.available
      ? (availability.data.reason ?? "unavailable")
      : null;

  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<CheckoutValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      renter_name: "",
      renter_phone: "",
      renter_license_number: "",
      notes: "",
      terms_accepted: false,
    },
  });
  const { alert, setAlert, handle, retryIn } = useApiFormErrors(setError, FIELDS);

  // Pre-fill from the profile once it is known; the customer can still edit every field.
  const prefilled = useRef(false);
  useEffect(() => {
    if (customer && !prefilled.current) {
      prefilled.current = true;
      reset({
        renter_name: customer.name,
        renter_phone: customer.phone.startsWith("62")
          ? `0${customer.phone.slice(2)}`
          : customer.phone,
        renter_license_number: customer.license_number ?? "",
        notes: "",
        terms_accepted: false,
      });
    }
  }, [customer, reset]);

  const mutation = useMutation({
    mutationFn: ({
      values,
      priceToken,
      key,
    }: {
      values: CheckoutValues;
      priceToken: string;
      key: string;
    }) =>
      createBooking(
        {
          car: car.slug,
          branch: car.branch.slug,
          pickup_at: selection.pickupAt,
          return_at: selection.returnAt,
          renter_name: values.renter_name.trim(),
          renter_phone: cleanPhone(values.renter_phone),
          renter_license_number: cleanLicense(values.renter_license_number),
          notes: values.notes.trim(),
          terms_accepted: values.terms_accepted,
          price_token: priceToken,
        },
        key,
      ),
  });

  /** One idempotency key per attempt: kept while the same values are resent, new otherwise. */
  function keyFor(values: CheckoutValues, priceToken: string): string {
    const signature = JSON.stringify([values, priceToken]);
    if (!attempt.current || attempt.current.signature !== signature) {
      attempt.current = { key: newKey(), signature };
    }
    return attempt.current.key;
  }

  async function submit(values: CheckoutValues, priceToken: string) {
    if (submitting.current) {
      return;
    }
    submitting.current = true;
    setAlert(null);
    setLimitReached(false);
    try {
      const booking: MyBooking = await mutation.mutateAsync({
        values,
        priceToken,
        key: keyFor(values, priceToken),
      });
      clearSelection();
      queryClient.setQueryData(bookingKeys.mine(booking.code), booking);
      router.push(`/pemesanan/${booking.code}/bayar`);
    } catch (error) {
      onError(error);
    } finally {
      submitting.current = false;
    }
  }

  function onError(error: unknown) {
    const code = errorCode(error);
    if (code === "car_unavailable") {
      setCarTaken(true);
      return;
    }
    if (code === "price_changed" && error instanceof ApiError) {
      const details = error.errors[0]?.details as PriceChange | undefined;
      if (details?.price && details.price_token) {
        setPriceChange(details);
        return;
      }
    }
    if (code === "open_booking_limit") {
      setLimitReached(true);
      setAlert({ tone: "warning", message: (error as ApiError).message });
      return;
    }
    if (code === "idempotency_key_reused") {
      attempt.current = null;
      setAlert({
        tone: "warning",
        message: "Permintaan sebelumnya berbeda. Tekan Buat Pemesanan sekali lagi.",
      });
      return;
    }
    if (error instanceof ApiError && error.status === 403) {
      setAlert({
        tone: "danger",
        message: "Akun Anda tidak dapat membuat pemesanan. Hubungi admin.",
      });
      return;
    }
    handle(error);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    void handleSubmit((values) => {
      if (token) {
        void submit(values, token);
      }
    })(event);
  }

  function continueWithNewPrice() {
    if (!priceChange) {
      return;
    }
    const change = priceChange;
    setConfirmed(change);
    setPriceChange(null);
    void handleSubmit((values) => submit(values, change.price_token))();
  }

  const busy = mutation.isPending;
  const canSubmit = token !== null && !unavailable && !availability.isPending && retryIn === 0;

  return (
    <div className="max-w-page mx-auto px-4 pt-8 pb-32 md:px-6 lg:pb-16 xl:px-8">
      <Stepper steps={CHECKOUT_STEPS} current={2} />
      <h1 className="text-h2 text-text mt-6">Data penyewa</h1>

      <div className="mt-8 grid gap-8 lg:grid-cols-3 lg:gap-12">
        <aside aria-labelledby="summary-title" className="lg:order-2">
          <details open className="bg-surface group rounded-lg shadow-md lg:sticky lg:top-24">
            <summary className="focus-visible:focus-ring cursor-pointer list-none rounded-lg p-6 lg:pointer-events-none">
              <span id="summary-title" className="text-h4 text-text">
                Ringkasan pemesanan
              </span>
            </summary>
            <div className="px-6 pb-6">
              <CheckoutSummary
                car={car}
                selection={selection}
                price={price}
                loading={availability.isPending}
                unavailable={unavailable}
              />
            </div>
          </details>
        </aside>

        <form
          noValidate
          onSubmit={onSubmit}
          className="flex flex-col gap-5 lg:order-1 lg:col-span-2"
        >
          <FormAlert alert={alert} />
          {limitReached ? (
            <p className="text-body-sm">
              <Link href="/pemesanan" className={linkClass}>
                Lihat pemesanan saya
              </Link>
            </p>
          ) : null}
          <Field label="Nama penyewa" error={errors.renter_name?.message} required>
            <Input autoComplete="name" {...register("renter_name")} />
          </Field>
          <Field
            label="No. HP"
            help="Contoh: 0812 3456 7890"
            error={errors.renter_phone?.message}
            required
          >
            <Input type="tel" inputMode="tel" autoComplete="tel" {...register("renter_phone")} />
          </Field>
          <Field
            label="Nomor SIM"
            help="12–16 huruf atau angka. Dicocokkan saat pengambilan mobil."
            error={errors.renter_license_number?.message}
            required
          >
            <Input autoComplete="off" {...register("renter_license_number")} />
          </Field>
          <Field label="Catatan (opsional)" error={errors.notes?.message}>
            <Textarea rows={3} maxLength={500} {...register("notes")} />
          </Field>
          <Controller
            control={control}
            name="terms_accepted"
            render={({ field }) => (
              <div className="flex flex-col gap-1">
                <Checkbox
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  invalid={Boolean(errors.terms_accepted)}
                  describedBy={errors.terms_accepted ? "terms-error" : undefined}
                  label="Saya setuju dengan Syarat & Ketentuan dan memahami bahwa mobil dilengkapi GPS"
                />
                {/* Links sit outside the label so the checkbox keeps a complete accessible name. */}
                <p className="text-caption text-text-muted pl-8">
                  Baca{" "}
                  <Link href="/syarat-ketentuan" target="_blank" className={linkClass}>
                    Syarat &amp; Ketentuan
                  </Link>{" "}
                  dan{" "}
                  <Link href="/kebijakan-privasi" target="_blank" className={linkClass}>
                    Kebijakan Privasi
                  </Link>{" "}
                  (tab baru).
                </p>
                {errors.terms_accepted ? (
                  <p id="terms-error" className="text-caption text-danger">
                    {errors.terms_accepted.message}
                  </p>
                ) : null}
              </div>
            )}
          />

          <div className="bg-surface/95 border-border fixed inset-x-0 bottom-0 z-(--z-sticky) border-t p-4 backdrop-blur-md lg:static lg:border-0 lg:bg-transparent lg:p-0">
            <Button type="submit" size="lg" fullWidth loading={busy} disabled={!canSubmit || busy}>
              {retryIn > 0 ? `Coba lagi dalam ${retryIn} detik` : "Buat Pemesanan"}
            </Button>
          </div>
        </form>
      </div>

      <PriceChangedDialog
        change={priceChange}
        onContinue={continueWithNewPrice}
        onCancel={() => setPriceChange(null)}
      />
      <CarTakenDialog
        open={carTaken}
        carSlug={car.slug}
        rental={rental}
        onClose={() => setCarTaken(false)}
      />
    </div>
  );
}
