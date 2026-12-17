export type Peran = "PENGGUNA" | "VERIFIKATOR" | "ADMIN";
export type Pengguna = {
  id: string;
  peran: Peran;
  nama?: string;
  email?: string;
};

// Matriks akses: izin yang tidak tercantum berarti ditolak (deny by default)
export const IZIN = {
  "item:buat": ["PENGGUNA", "VERIFIKATOR", "ADMIN"],
  "item:kelola-semua": ["ADMIN"],
  "ulasan:buat": ["PENGGUNA", "VERIFIKATOR", "ADMIN"],
  "ulasan:kelola-semua": ["VERIFIKATOR", "ADMIN"],
  "pengguna:lihat": ["ADMIN"],
  "pengguna:ubah-peran": ["ADMIN"],
} as const satisfies Record<string, readonly Peran[]>;

export type Izin = keyof typeof IZIN;

export function boleh(p: Pengguna, izin: Izin): boolean {
  return (IZIN[izin] as readonly Peran[]).includes(p.peran);
}

// Kepemilikan: selain ADMIN (pemegang item:kelola-semua), hanya item milik sendiri
export function cakupanItem(p: Pengguna) {
  return boleh(p, "item:kelola-semua") ? {} : { pemilikId: p.id };
}
