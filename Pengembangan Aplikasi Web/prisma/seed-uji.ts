import { bersihkanDb, buatAkunUji, buatItemUji, prismaUji } from "../tests/fixture";

async function main() {
  await bersihkanDb();

  const p1 = await buatAkunUji("pengguna1");
  const p2 = await buatAkunUji("pengguna2");
  await buatAkunUji("admin", "ADMIN");

  await buatItemUji(p1.id, "Hutan Adat Uji Pemohon 1", "HutanAdat", 9001);
  await buatItemUji(p2.id, "Zona Sagu Uji Pemohon 2", "ZonaSagu", 9002);

  // Sinkronkan sequence autoincrement PostgreSQL agar insert baru setelah ID 9001/9002 tidak bentrok
  await prismaUji.$queryRaw`
    SELECT setval(pg_get_serial_sequence('"Item"', 'id'), COALESCE((SELECT MAX(id) FROM "Item"), 1))
  `;

  console.log("Seed uji selesai: 3 akun dan 2 item sintetis.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prismaUji.$disconnect());
