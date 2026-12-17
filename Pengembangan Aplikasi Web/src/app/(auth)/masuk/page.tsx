import React from "react";
import type { Metadata } from "next";
import { FormMasuk } from "./form-masuk";

export const metadata: Metadata = {
  title: "Masuk Akun — TanahKita Mimika",
};

export default function HalamanMasuk() {
  return (
    <div className="py-12 px-4 sm:px-6 lg:px-8">
      <FormMasuk />
    </div>
  );
}
