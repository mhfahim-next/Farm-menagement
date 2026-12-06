import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BlogForm } from "@/components/blog-form";
import { Card, PageHeader } from "@/components/ui";
import { requireDoctor } from "@/lib/auth";
import type { BlogCategory, BlogImage } from "@/lib/blog";
import { getI18n } from "@/lib/i18n/server";
import { createDoctorPost } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("doctor.blog.new") };
}

export default async function NewDoctorPostPage() {
  const { supabase, profile } = await requireDoctor();
  if (!profile.doctor_verified) redirect("/doctor/blog");
  const { t } = await getI18n();
  const [{ data: categories }, { data: images }] = await Promise.all([
    supabase.from("blog_categories").select("*").order("sort_order"),
    supabase.from("blog_images").select("*").order("created_at", { ascending: false }),
  ]);

  return (
    <>
      <PageHeader title={t("doctor.blog.new")} description={t("doctor.blog.newDesc")} />
      <Card className="max-w-3xl">
        <BlogForm
          mode="doctor"
          action={createDoctorPost}
          submitLabel={t("doctor.blog.save")}
          categories={(categories ?? []) as BlogCategory[]}
          tags={[]}
          images={(images ?? []) as BlogImage[]}
        />
      </Card>
    </>
  );
}
