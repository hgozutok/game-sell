import { Migration } from "@mikro-orm/migrations"

/**
 * Urun listeleme (/store/products/search) sorgularini ucuzlatan indeksler.
 *
 * - product(created_at DESC, id DESC): varsayilan siralamada yuzeysel sayfalar
 *   bu indeks uzerinde yurunur (bkz. utils/product-listing.ts).
 * - kinguin_product(medusa_product_id): urun detayi her istekte bu kolonla
 *   araniyordu; indeks yoklugunda 1 GB'lik tablo bastan sona taraniyordu.
 *
 * Her iki cumle de idempotenttir. product tablosu cekirdek urun modulunun
 * gocuyle olusur: tablo henuz yoksa (sifirdan kurulum) ilk cumle hata verir,
 * modul gocleri tamamlaninca tekrar calistirilmasi yeterlidir.
 *
 * Canlida indeksler 2026-12-11'de CONCURRENTLY (kilitlenmeden) olusturulmustu;
 * burada hicbir sey degistirmeden kayda gecer.
 */
export class Migration20261211150000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create index if not exists "IDX_product_created_at_id" on "product" ("created_at" desc, "id" desc) where "deleted_at" is null;`
    )
    this.addSql(
      `create index if not exists "IDX_kinguin_product_medusa_product_id" on "kinguin_product" ("medusa_product_id") where "deleted_at" is null;`
    )
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_kinguin_product_medusa_product_id";`)
    this.addSql(`drop index if exists "IDX_product_created_at_id";`)
  }
}
