/* task-22 / seo.md §3.1 — alle 7 öffentlichen Routen, abgeleitet aus
   products.ts; kein lastModified (erfundene Daten verboten, research.md). */
import type { MetadataRoute } from "next";
import { products } from "@/lib/products";
import { productUrl, siteUrl } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteUrl(), changeFrequency: "monthly", priority: 1 },
    { url: siteUrl("technology/"), changeFrequency: "monthly", priority: 0.8 },
    { url: siteUrl("products/"), changeFrequency: "monthly", priority: 0.8 },
    { url: siteUrl("research/"), changeFrequency: "monthly", priority: 0.7 },
    { url: siteUrl("documentation/"), changeFrequency: "monthly", priority: 0.7 },
    { url: siteUrl("contact/"), changeFrequency: "monthly", priority: 0.7 },
    { url: siteUrl("playground/"), changeFrequency: "monthly", priority: 0.7 },
    { url: siteUrl("licenses/"), changeFrequency: "yearly", priority: 0.4 },
    { url: siteUrl("privacy/"), changeFrequency: "yearly", priority: 0.4 },
    ...products.map((p) => ({
      url: productUrl(p.id),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    // TRACE läuft über die eigene Route /world/trace und ist bewusst nicht im
    // public-Fünfer (products) — daher hier explizit. Konvention wie oben:
    // kein lastModified, keine erfundenen Daten.
    { url: siteUrl("world/trace/"), changeFrequency: "monthly", priority: 0.8 },
    // Maschinenlesbare Produktübersicht für Agenten (kein Ranking-Faktor bei
    // Google, aber Teil der llms.txt-v2-Discovery).
    { url: siteUrl("llms.txt"), changeFrequency: "monthly", priority: 0.3 },
  ];
}
