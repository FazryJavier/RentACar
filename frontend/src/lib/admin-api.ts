import {
  ApiError,
  apiDelete,
  apiGet,
  apiGetPage,
  apiPatch,
  apiPost,
  apiUpload,
  type Page,
} from "@/lib/api";

export type Brand = {
  id: number;
  name: string;
  slug: string;
  logo_url: string | null;
  version: number;
  created_at: string;
  updated_at: string;
};

export type Category = {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  version: number;
  created_at: string;
  updated_at: string;
};

export type Branch = {
  id: number;
  name: string;
  slug: string;
  address: string;
  city: string;
  phone: string;
  opening_time: string;
  closing_time: string;
  latitude: string;
  longitude: string;
  is_active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
};

export type ListParams = Record<string, string>;

function query(params: ListParams): string {
  const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== ""));
  const text = search.toString();
  return text ? `?${text}` : "";
}

/** Typed CRUD calls for one admin resource (`/admin/<resource>`). */
export function adminResource<T extends { id: number }, Body extends object>(resource: string) {
  return {
    list: (params: ListParams, signal?: AbortSignal): Promise<Page<T>> =>
      apiGetPage<T>(`/admin/${resource}${query(params)}`, { signal }),
    get: (id: number): Promise<T> => apiGet<T>(`/admin/${resource}/${id}`),
    create: (body: Body): Promise<T> => apiPost<T>(`/admin/${resource}`, body),
    update: (id: number, body: Partial<Body> & { version: number }): Promise<T> =>
      apiPatch<T>(`/admin/${resource}/${id}`, body),
    remove: (id: number): Promise<null> => apiDelete<null>(`/admin/${resource}/${id}`),
  };
}

export type BrandBody = { name: string };
export type CategoryBody = { name: string; description: string | null; sort_order: number };
export type BranchBody = Omit<
  Branch,
  "id" | "slug" | "version" | "created_at" | "updated_at" | "latitude" | "longitude"
> & {
  latitude: number;
  longitude: number;
};

export const brandsApi = {
  ...adminResource<Brand, BrandBody>("brands"),
  uploadLogo: (id: number, file: File): Promise<Brand> => {
    const form = new FormData();
    form.append("logo", file);
    return apiUpload<Brand>(`/admin/brands/${id}/logo`, form);
  },
  removeLogo: (id: number): Promise<Brand> => apiDelete<Brand>(`/admin/brands/${id}/logo`),
};
export const categoriesApi = adminResource<Category, CategoryBody>("categories");
export const branchesApi = adminResource<Branch, BranchBody>("branches");

export type CarStatus = "active" | "maintenance" | "inactive";
export type Transmission = "manual" | "automatic";
export type FuelType = "gasoline" | "diesel" | "hybrid" | "electric";

type Ref = { id: number; name: string };

export type CarListItem = {
  id: number;
  slug: string;
  model_name: string;
  year: number;
  plate_number: string;
  color: string;
  status: CarStatus;
  daily_price: number;
  brand: Ref;
  category: Ref;
  branch: Ref;
  thumbnail_url: string | null;
  photos_count: number;
  has_3d: boolean;
};

export type CarPhoto = {
  id: number;
  sort_order: number;
  is_main: boolean;
  alt_text: string;
  processing: boolean;
  /** WebP URLs by width once processed. */
  urls: Record<"480" | "960" | "1440", string> | null;
};

export type Vec3 = [number, number, number];

export type CarModel3d = {
  url: string;
  poster_url: string | null;
  camera: { position: Vec3; target: Vec3 } | null;
  file_size: number;
  source_name: string;
  source_url: string | null;
  license: string;
  is_illustrative: boolean;
  model_version: number;
  updated_at: string | null;
};

export type ConditionArea = "front" | "rear" | "left" | "right" | "roof" | "interior" | "wheel";
export type ConditionSeverity = "minor" | "moderate" | "major";

export type CarCondition = {
  id: number;
  number: number;
  area: ConditionArea;
  severity: ConditionSeverity;
  description: string;
  position: Vec3 | null;
  normal: Vec3 | null;
  model_version: number | null;
  needs_reposition: boolean;
  inspected_on: string;
  is_resolved: boolean;
  resolved_at: string | null;
  photos: { id: number; url: string }[];
};

export type CarInspection = {
  id: number;
  inspected_at: string;
  odometer_km: number;
  notes: string | null;
  admin: { id: number; name: string } | null;
};

export type Car = {
  id: number;
  slug: string;
  brand: Ref;
  category: Ref;
  branch: Ref;
  model_name: string;
  year: number;
  plate_number: string;
  color: string;
  transmission: Transmission;
  fuel_type: FuelType;
  seats: number;
  luggage_capacity: number | null;
  daily_price: number;
  deposit: number;
  status: CarStatus;
  description: string | null;
  features: string[];
  has_3d: boolean;
  model_3d: CarModel3d | null;
  last_inspected_at: string | null;
  photos: CarPhoto[];
  version: number;
  created_at: string;
  updated_at: string;
};

export type CarBody = {
  brand_id: number;
  category_id: number;
  branch_id?: number;
  model_name: string;
  year: number;
  plate_number: string;
  color: string;
  transmission: Transmission;
  fuel_type: FuelType;
  seats: number;
  luggage_capacity: number | null;
  daily_price: number;
  deposit: number;
  status: CarStatus;
  description: string | null;
  features: string[];
};

export type CarUpdateBody = Partial<CarBody> & {
  version: number;
  force_cancel_bookings?: boolean;
  cancel_reason?: string;
};

export const carsApi = {
  list: (params: ListParams, signal?: AbortSignal): Promise<Page<CarListItem>> =>
    apiGetPage<CarListItem>(`/admin/cars${query(params)}`, { signal }),
  get: (id: number, signal?: AbortSignal): Promise<Car> =>
    apiGet<Car>(`/admin/cars/${id}`, { signal }),
  create: (body: CarBody): Promise<Car> => apiPost<Car>("/admin/cars", body),
  update: (id: number, body: CarUpdateBody): Promise<Car> =>
    apiPatch<Car>(`/admin/cars/${id}`, body),
  remove: (id: number): Promise<null> => apiDelete<null>(`/admin/cars/${id}`),
};

export const carPhotosApi = {
  upload: (carId: number, file: File): Promise<CarPhoto> => {
    const form = new FormData();
    form.append("photo", file);
    return apiUpload<CarPhoto>(`/admin/cars/${carId}/photos`, form);
  },
  reorder: (carId: number, photoIds: number[]): Promise<CarPhoto[]> =>
    apiPatch<CarPhoto[]>(`/admin/cars/${carId}/photos/order`, { photo_ids: photoIds }),
  remove: (carId: number, photoId: number): Promise<null> =>
    apiDelete<null>(`/admin/cars/${carId}/photos/${photoId}`),
};

export type ModelCredit = {
  source_name: string;
  source_url: string | null;
  license: string;
  is_illustrative: boolean;
};

export const carModelApi = {
  upload: (carId: number, file: File, credit: ModelCredit): Promise<CarModel3d> => {
    const form = new FormData();
    form.append("file", file);
    form.append("source_name", credit.source_name);
    form.append("license", credit.license);
    form.append("is_illustrative", credit.is_illustrative ? "1" : "0");
    if (credit.source_url) {
      form.append("source_url", credit.source_url);
    }
    return apiUpload<CarModel3d>(`/admin/cars/${carId}/model`, form);
  },
  update: (
    carId: number,
    body: Partial<ModelCredit> & { camera?: { position: Vec3; target: Vec3 } },
  ): Promise<CarModel3d> => apiPatch<CarModel3d>(`/admin/cars/${carId}/model`, body),
  poster: (carId: number, poster: Blob): Promise<CarModel3d> => {
    const form = new FormData();
    form.append("poster", poster, "poster.webp");
    return apiUpload<CarModel3d>(`/admin/cars/${carId}/model/poster`, form);
  },
  remove: (carId: number): Promise<null> => apiDelete<null>(`/admin/cars/${carId}/model`),
};

export type ConditionBody = {
  area: ConditionArea;
  severity: ConditionSeverity;
  description: string;
  inspected_on: string;
  position?: Vec3;
  normal?: Vec3;
  is_resolved?: boolean;
};

export const conditionsApi = {
  list: (carId: number, signal?: AbortSignal): Promise<CarCondition[]> =>
    apiGet<CarCondition[]>(`/admin/cars/${carId}/conditions`, { signal }),
  create: (carId: number, body: ConditionBody): Promise<CarCondition> =>
    apiPost<CarCondition>(`/admin/cars/${carId}/conditions`, body),
  update: (carId: number, id: number, body: Partial<ConditionBody>): Promise<CarCondition> =>
    apiPatch<CarCondition>(`/admin/cars/${carId}/conditions/${id}`, body),
  remove: (carId: number, id: number): Promise<null> =>
    apiDelete<null>(`/admin/cars/${carId}/conditions/${id}`),
  uploadPhoto: (carId: number, id: number, file: File): Promise<CarCondition> => {
    const form = new FormData();
    form.append("photo", file);
    return apiUpload<CarCondition>(`/admin/cars/${carId}/conditions/${id}/photos`, form);
  },
  removePhoto: (carId: number, id: number, photoId: number): Promise<CarCondition> =>
    apiDelete<CarCondition>(`/admin/cars/${carId}/conditions/${id}/photos/${photoId}`),
};

export const inspectionsApi = {
  list: (carId: number, signal?: AbortSignal): Promise<CarInspection[]> =>
    apiGet<CarInspection[]>(`/admin/cars/${carId}/inspections`, { signal }),
  create: (
    carId: number,
    body: { inspected_at: string; odometer_km: number; notes: string | null },
  ): Promise<CarInspection> => apiPost<CarInspection>(`/admin/cars/${carId}/inspections`, body),
};

/** A booking that blocks a car change (409 `car_has_active_bookings`). */
export type BlockingBooking = { code: string; status: string; pickup_at: string };

export type AdminErrorKind =
  | { kind: "fields"; fields: Record<string, string> }
  | { kind: "active-bookings"; message: string; bookings: BlockingBooking[] }
  | { kind: "conflict"; message: string }
  | { kind: "in-use"; message: string }
  | { kind: "domain-conflict"; code: string; message: string }
  | { kind: "forbidden"; message: string }
  | { kind: "unauthenticated"; message: string }
  | { kind: "other"; message: string };

/** 409 codes whose server message explains what to do (shown as is in the form or dialog). */
export const DOMAIN_CONFLICT_CODES = [
  "self_modification",
  "last_super_admin",
  "customer_has_active_bookings",
];

export const FORBIDDEN_MESSAGE = "Anda tidak memiliki akses untuk tindakan ini.";
export const CONFLICT_MESSAGE = "Data sudah diubah admin lain.";

/** Classifies an admin API failure for forms and dialogs. */
export function mapAdminError(error: unknown): AdminErrorKind {
  if (!(error instanceof ApiError)) {
    return { kind: "other", message: "Tidak dapat terhubung ke server. Coba lagi." };
  }

  const code = error.errors[0]?.code;
  if (error.status === 409 && code === "version_conflict") {
    return { kind: "conflict", message: CONFLICT_MESSAGE };
  }
  if (error.status === 409 && code === "car_has_active_bookings") {
    const details = error.errors[0]?.details as { bookings?: BlockingBooking[] } | undefined;
    return { kind: "active-bookings", message: error.message, bookings: details?.bookings ?? [] };
  }
  if (error.status === 409 && code === "resource_in_use") {
    return { kind: "in-use", message: error.message };
  }
  if (error.status === 409 && code && DOMAIN_CONFLICT_CODES.includes(code)) {
    return { kind: "domain-conflict", code, message: error.message };
  }
  if (error.status === 403) {
    return { kind: "forbidden", message: FORBIDDEN_MESSAGE };
  }
  if (error.status === 401) {
    return { kind: "unauthenticated", message: error.message };
  }

  const fields: Record<string, string> = {};
  for (const item of error.errors) {
    if (item.field && !(item.field in fields)) {
      fields[item.field] = item.message;
    }
  }
  if (error.status === 422 && Object.keys(fields).length > 0) {
    return { kind: "fields", fields };
  }

  return { kind: "other", message: error.message };
}
