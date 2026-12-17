import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/prisma";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  user: {
    additionalFields: {
      role: {
        type: ["PENGGUNA", "VERIFIKATOR", "ADMIN"],
        required: false,
        defaultValue: "PENGGUNA",
        input: false, // tidak dapat diisi dari body pendaftaran (anti-mass-assignment)
      },
    },
  },
  plugins: [nextCookies()], // wajib plugin terakhir agar Server Action memasang cookie
});
