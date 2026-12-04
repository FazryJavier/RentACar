"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Eye } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { FormAlert } from "@/components/auth/form-alert";
import { BookingStatusBadge, Button, EmptyState, Skeleton, useToast } from "@/components/ui";
import { useCurrentAdmin } from "@/hooks/useCurrentAdmin";
import { mapAdminError } from "@/lib/admin-api";
import { adminUserKeys, customersApi, type AdminCustomer } from "@/lib/admin-users";
import { ApiError } from "@/lib/api";
import { formatDateTimeWib, formatRupiah } from "@/lib/format";
import { ConfirmDialog } from "../crud/confirm-dialog";
import { FormSheet } from "../crud/form-sheet";
import { BlockDialog } from "./block-dialog";
import { CUSTOMER_FORM_ID, CustomerForm } from "./customer-form";
import { CustomerStatusBadge, DASH } from "./labels";

type Dialog = "edit" | "block" | "unblock" | "delete" | null;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="bg-surface flex flex-col gap-4 rounded-lg p-4 shadow-sm md:p-6"
    >
      <h3 id={id} className="text-h4 text-text">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-text text-right">{children}</dd>
    </div>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  const mapped = mapAdminError(error);
  return mapped.kind === "fields" ? (Object.values(mapped.fields)[0] ?? fallback) : mapped.message;
}

/** Masked licence with an audited "show" button; the full number stays in component state. */
function LicenseNumber({ customer }: { customer: AdminCustomer }) {
  const [full, setFull] = useState<string | null>(null);
  const reveal = useMutation({
    mutationFn: () => customersApi.revealLicense(customer.id),
    onSuccess: (data) => setFull(data.license_number ?? DASH),
  });

  if (!customer.license_number_masked) {
    return <span>{DASH}</span>;
  }

  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-2">
      <span className="tabular">{full ?? customer.license_number_masked}</span>
      {full === null ? (
        <Button
          size="sm"
          variant="ghost"
          loading={reveal.isPending}
          onClick={() => reveal.mutate()}
        >
          <Eye aria-hidden="true" strokeWidth={1.75} />
          Tampilkan
        </Button>
      ) : null}
      {reveal.isError ? (
        <span role="alert" className="text-caption text-danger">
          {errorMessage(reveal.error, "Gagal menampilkan nomor SIM")}
        </span>
      ) : null}
    </span>
  );
}

function History({ customer }: { customer: AdminCustomer }) {
  if (customer.bookings.length === 0) {
    return (
      <p className="text-body-sm text-text-muted">Belum ada pemesanan yang bisa Anda lihat.</p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <table className="text-body-sm w-full min-w-xl text-left">
          <caption className="sr-only">Riwayat sewa {customer.name}</caption>
          <thead className="text-text-muted">
            <tr>
              <th scope="col" className="py-2 pr-4 font-semibold">
                Kode
              </th>
              <th scope="col" className="py-2 pr-4 font-semibold">
                Mobil
              </th>
              <th scope="col" className="py-2 pr-4 font-semibold">
                Cabang
              </th>
              <th scope="col" className="py-2 pr-4 font-semibold">
                Jadwal
              </th>
              <th scope="col" className="py-2 pr-4 font-semibold">
                Status
              </th>
              <th scope="col" className="py-2 text-right font-semibold">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {customer.bookings.map((booking) => (
              <tr key={booking.id} className="border-border border-t align-top">
                <td className="py-2 pr-4">
                  <Link
                    href={`/admin/pemesanan/${booking.id}`}
                    className="tabular text-text hover:text-accent focus-visible:focus-ring rounded-sm font-semibold whitespace-nowrap"
                  >
                    {booking.code}
                  </Link>
                </td>
                <td className="text-text py-2 pr-4">
                  <span className="flex flex-col">
                    <span>{booking.car.name}</span>
                    <span className="text-caption text-text-muted">{booking.car.plate_number}</span>
                  </span>
                </td>
                <td className="text-text py-2 pr-4">{booking.branch.name}</td>
                <td className="text-text py-2 pr-4 whitespace-nowrap">
                  {formatDateTimeWib(booking.pickup_at)}
                </td>
                <td className="py-2 pr-4">
                  <BookingStatusBadge status={booking.status} />
                </td>
                <td className="text-text py-2 text-right whitespace-nowrap">
                  {formatRupiah(booking.total_amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {customer.bookings_total > customer.bookings.length ? (
        <p className="text-caption text-text-muted">
          Menampilkan {customer.bookings.length} dari {customer.bookings_total} pemesanan terbaru.
        </p>
      ) : null}
    </div>
  );
}

function Detail({ customer, canEdit }: { customer: AdminCustomer; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [error, setError] = useState<string | null>(null);
  const [blockKey, setBlockKey] = useState(0);

  async function refreshList() {
    await queryClient.invalidateQueries({ queryKey: [adminUserKeys.customers] });
  }

  function saved(next: AdminCustomer, message: string) {
    queryClient.setQueryData(adminUserKeys.customer(customer.id), next);
    setDialog(null);
    toast.show({ tone: "success", title: message });
    void refreshList();
  }

  const action = useMutation({
    mutationFn: async (
      input: { kind: "block"; reason: string } | { kind: "unblock" | "delete" },
    ) => {
      if (input.kind === "block") {
        return { input, result: await customersApi.block(customer.id, input.reason) };
      }
      if (input.kind === "unblock") {
        return { input, result: await customersApi.unblock(customer.id) };
      }
      await customersApi.remove(customer.id);
      return { input, result: null };
    },
    onMutate: () => setError(null),
    onSuccess: ({ input, result }) => {
      if (input.kind === "delete") {
        setDialog(null);
        toast.show({ tone: "success", title: "Pelanggan dihapus dan datanya dianonimkan" });
        queryClient.removeQueries({ queryKey: adminUserKeys.customer(customer.id) });
        void refreshList();
        router.push("/admin/pelanggan");
        return;
      }
      if (result) {
        saved(
          result,
          input.kind === "block" ? "Pelanggan diblokir" : "Pelanggan diaktifkan kembali",
        );
      }
    },
    onError: (failure) => {
      const mapped = mapAdminError(failure);
      if (mapped.kind === "unauthenticated") {
        router.push("/admin/masuk");
        return;
      }
      setError(errorMessage(failure, "Tindakan gagal. Coba lagi."));
    },
  });

  const openDialog = (next: Dialog) => {
    setError(null);
    if (next === "block") {
      setBlockKey((key) => key + 1);
    }
    setDialog(next);
  };
  const close = (open: boolean) => (open ? undefined : setDialog(null));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h3 text-text">{customer.name}</h2>
          <CustomerStatusBadge blocked={customer.is_blocked} />
        </div>
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => openDialog("edit")}>
              Ubah
            </Button>
            {customer.is_blocked ? (
              <Button size="sm" variant="secondary" onClick={() => openDialog("unblock")}>
                Aktifkan
              </Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => openDialog("block")}>
                Blokir
              </Button>
            )}
            <Button size="sm" variant="danger" onClick={() => openDialog("delete")}>
              Hapus
            </Button>
          </div>
        ) : null}
      </div>

      {customer.is_blocked ? (
        <FormAlert
          alert={{
            tone: "warning",
            message: `Akun diblokir${customer.blocked_reason ? `: ${customer.blocked_reason}` : "."}`,
          }}
        />
      ) : null}

      <Section id="customer-profile" title="Profil">
        <dl className="text-body-sm flex flex-col gap-2">
          <Row label="Email">{customer.email}</Row>
          <Row label="Telepon">
            <span className="tabular">{customer.phone}</span>
          </Row>
          <Row label="Alamat">{customer.address ?? DASH}</Row>
          <Row label="Nomor SIM">
            <LicenseNumber customer={customer} />
          </Row>
          <Row label="Terdaftar">{formatDateTimeWib(customer.created_at)}</Row>
          <Row label="Login terakhir">
            {customer.last_login_at ? formatDateTimeWib(customer.last_login_at) : DASH}
          </Row>
        </dl>
      </Section>

      <Section id="customer-history" title="Riwayat sewa">
        <History customer={customer} />
      </Section>

      {canEdit ? (
        <>
          <FormSheet
            open={dialog === "edit"}
            onOpenChange={close}
            title="Ubah pelanggan"
            footer={
              <>
                <Button variant="secondary" onClick={() => setDialog(null)}>
                  Batal
                </Button>
                <Button type="submit" form={CUSTOMER_FORM_ID}>
                  Simpan
                </Button>
              </>
            }
          >
            {dialog === "edit" ? (
              <CustomerForm
                customer={customer}
                onSaved={(next) => saved(next, "Data pelanggan disimpan")}
              />
            ) : null}
          </FormSheet>
          <BlockDialog
            key={blockKey}
            open={dialog === "block"}
            name={customer.name}
            loading={action.isPending}
            error={dialog === "block" ? error : null}
            onConfirm={(reason) => action.mutate({ kind: "block", reason })}
            onOpenChange={close}
          />
          <ConfirmDialog
            open={dialog === "unblock"}
            onOpenChange={close}
            title="Aktifkan kembali pelanggan?"
            description={`${customer.name} bisa masuk dan memesan lagi.`}
            confirmLabel="Aktifkan"
            loading={action.isPending}
            error={dialog === "unblock" ? error : null}
            onConfirm={() => action.mutate({ kind: "unblock" })}
          />
          <ConfirmDialog
            open={dialog === "delete"}
            onOpenChange={close}
            title="Hapus pelanggan ini?"
            description="Pemesanan yang menunggu pembayaran atau verifikasi dibatalkan, lalu nama, kontak, alamat, nomor SIM, dan bukti pembayaran pelanggan dianonimkan permanen. Riwayat pemesanan tetap tersimpan tanpa data pribadi."
            loading={action.isPending}
            error={dialog === "delete" ? error : null}
            onConfirm={() => action.mutate({ kind: "delete" })}
          />
        </>
      ) : null}
    </div>
  );
}

/** `/admin/pelanggan/[id]`: profile, licence reveal, rental history and Super Admin actions. */
export function CustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0;
  const me = useCurrentAdmin();
  const canEdit = me.status === "signed-in" && me.admin.role === "super_admin";
  const query = useQuery({
    queryKey: adminUserKeys.customer(id),
    queryFn: ({ signal }) => customersApi.get(id, signal),
    enabled: valid,
    retry: false,
  });

  const notFound = !valid || (query.error instanceof ApiError && query.error.status === 404);

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/admin/pelanggan"
        className="text-body-sm text-text-muted hover:text-text focus-visible:focus-ring inline-flex items-center gap-1 self-start rounded-sm"
      >
        <ArrowLeft aria-hidden="true" strokeWidth={1.75} className="size-4" />
        Daftar pelanggan
      </Link>
      {notFound ? (
        <EmptyState
          title="Pelanggan tidak ditemukan"
          description="Pelanggan ini tidak ada atau sudah dihapus."
        />
      ) : query.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-48 rounded-lg" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
      ) : query.isError ? (
        <div className="flex flex-col gap-3">
          <FormAlert alert={{ tone: "danger", message: "Data pelanggan gagal dimuat." }} />
          <div>
            <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
              Coba lagi
            </Button>
          </div>
        </div>
      ) : (
        <Detail customer={query.data} canEdit={canEdit} />
      )}
    </div>
  );
}
