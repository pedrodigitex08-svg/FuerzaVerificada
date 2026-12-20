import { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";

export const revalidate = 3600;

interface SitemapJobRow {
  id: string;
  updated_at?: string | null;
  created_at?: string | null;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL || "https://fuerza-verificada.vercel.app";
  const lastModified = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}`,
      lastModified,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/vacantes`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/guarda/vacantes`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/precios-empresas`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/login`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/terminos`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}/privacidad`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];

  let dynamicJobRoutes: MetadataRoute.Sitemap = [];

  try {
    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      "https://lihghugfobzvglyrnxpp.supabase.co";
    const supabaseAnonKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      "sb_publishable_IKiRr--RHawb7ejqLSnTvQ_Jc2TbbO6";

    if (supabaseUrl && supabaseAnonKey) {
      const supabase = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false },
      });

      let rows: SitemapJobRow[] = [];

      const primary = await supabase
        .from("job_posts")
        .select("id, updated_at, created_at")
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(500);

      if (!primary.error && Array.isArray(primary.data)) {
        rows = primary.data as SitemapJobRow[];
      } else {
        const fallback = await supabase
          .from("job_posts")
          .select("id, created_at")
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(500);

        if (!fallback.error && Array.isArray(fallback.data)) {
          rows = fallback.data as SitemapJobRow[];
        }
      }

      dynamicJobRoutes = rows
        .filter((job) => typeof job.id === "string" && job.id.length > 0)
        .map((job) => {
          const rawDate = job.updated_at || job.created_at;
          const parsedDate = rawDate ? new Date(rawDate) : lastModified;
          return {
            url: `${baseUrl}/vacantes/${job.id}`,
            lastModified: Number.isNaN(parsedDate.getTime())
              ? lastModified
              : parsedDate,
            changeFrequency: "daily" as const,
            priority: 0.8,
          };
        });
    }
  } catch {
    dynamicJobRoutes = [];
  }

  return [...staticRoutes, ...dynamicJobRoutes];
}
